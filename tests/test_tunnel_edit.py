import importlib.util,pathlib,sys,tempfile,unittest
from unittest.mock import patch,MagicMock
# Windows unit tests exercise rollback; Ubuntu live tests exercise the real flock.
try:import fcntl
except ImportError:sys.modules["fcntl"]=MagicMock()
sys.path.insert(0,str(pathlib.Path('remote').resolve()))
import control_plane as p
class EditTests(unittest.TestCase):
 def test_reject_invalid_topology_before_mutation(self):
  with tempfile.TemporaryDirectory() as folder,patch.object(p,'ROOT',pathlib.Path(folder)):
   p.save('settings.json',{'nodeId':'main'});p.save('inventory-tunnels.json',[{'id':'t','name':'Old','type':'standard','entryServerId':'de','exitServerId':'main','ports':{}}])
   with patch.object(p,'tunnel_peer_call') as call:
    for exits in [['de'],['main','de'],[]]:
     with self.assertRaises(ValueError):p.update_installed_tunnel('t',{'name':'New','type':'reverse','entryServerId':'de','exitServerIds':exits,'multiExitStrategy':'round-robin'})
    call.assert_not_called()
 def test_failed_activation_restores_both_generations_and_registry(self):
  old={'id':'t','name':'Old','type':'standard','entryServerId':'de','exitServerId':'main','entryGeneration':'e0','exitGeneration':'x0','ports':{'wireguard':51821}}
  with tempfile.TemporaryDirectory() as folder,patch.object(p,'ROOT',pathlib.Path(folder)):
   p.save('settings.json',{'nodeId':'main','host':'155.103.69.51'});p.save('inventory-peers.json',[{'nodeId':'de','host':'91.107.186.66'}]);p.save('inventory-tunnels.json',[old]);calls=[]
   def remote(node,id,payload):
    calls.append((node,payload))
    if payload['operation']=='metadata':return {'relayPort':24443,'targetPorts':{'wireguard':51820},'protocolTypes':{'custom-vmess':'vmess'}}
    if payload['operation']=='stage':return {'generation':'new-'+node}
    if payload['operation']=='activate' and node=='main':raise ValueError('connection lost')
    return True
   with patch.object(p,'tunnel_peer_call',side_effect=remote),patch('tunnel_pki.generate_credentials',return_value={'server':{},'client':{}}):
    with self.assertRaises(ValueError):p.update_installed_tunnel('t',{'name':'New','type':'reverse','entryServerId':'de','exitServerIds':['main'],'multiExitStrategy':'round-robin'})
   self.assertEqual([node for node,payload in calls if payload['operation']=='restore'],['main','de'])
   self.assertTrue(all(payload['protocolTypes']=={'custom-vmess':'vmess'} for node,payload in calls if payload['operation']=='stage'))
   self.assertEqual(p.load('tunnel-edit-pending.json'),{})
   self.assertEqual(p.load('inventory-tunnels.json'),[old])
 def test_mismatched_protocol_types_rejected_before_staging(self):
  old={'id':'t','name':'Old','type':'standard','entryServerId':'de','exitServerId':'main','ports':{'custom-vmess':28080}}
  with tempfile.TemporaryDirectory() as folder,patch.object(p,'ROOT',pathlib.Path(folder)):
   p.save('settings.json',{'nodeId':'main'});p.save('inventory-tunnels.json',[old]);calls=[]
   def remote(node,id,payload):
    calls.append(payload['operation'])
    return {'relayPort':24443,'targetPorts':{'custom-vmess':18080},'protocolTypes':{'custom-vmess':'vmess' if node=='de' else 'vless'}}
   with patch.object(p,'tunnel_peer_call',side_effect=remote),patch('tunnel_pki.generate_credentials') as credentials:
    with self.assertRaisesRegex(ValueError,'metadata differs'):p.update_installed_tunnel('t',{'name':'New','type':'reverse','entryServerId':'de','exitServerIds':['main'],'multiExitStrategy':'round-robin'})
   self.assertEqual(calls,['metadata','metadata']);credentials.assert_not_called()
   self.assertEqual(p.load('tunnel-edit-pending.json',{}),{})
 def test_recovery_keeps_journal_when_a_newer_generation_is_seen(self):
  old={'id':'t','type':'reverse','entryServerId':'de','exitServerId':'main','entryGeneration':'e0','exitGeneration':'x0'}
  with tempfile.TemporaryDirectory() as folder,patch.object(p,'ROOT',pathlib.Path(folder)):
   record={'id':'t','previous':old,'staged':{},'attempted':[]};p.save('tunnel-edit-pending.json',record)
   with patch.object(p,'tunnel_peer_call',return_value={'generation':'unrelated-newer'}) as call:
    with self.assertRaises(ValueError):p.recover_pending_tunnel_edit()
   self.assertEqual(p.load('tunnel-edit-pending.json'),record)
   self.assertFalse(any(args[0][2]['operation']=='registry' for args in call.call_args_list))
 def test_recovery_restores_then_checks_both_sides_before_registry_commit(self):
  old={'id':'t','type':'reverse','entryServerId':'de','exitServerId':'main','entryGeneration':'e0','exitGeneration':'x0'}
  with tempfile.TemporaryDirectory() as folder,patch.object(p,'ROOT',pathlib.Path(folder)):
   p.save('tunnel-edit-pending.json',{'id':'t','previous':old,'staged':{'de':'e1'},'attempted':['de']});calls=[]
   def remote(node,id,payload):
    calls.append(payload['operation'])
    if payload['operation']=='health' and node=='main' and calls.count('health')==2:raise TimeoutError('TLS is reconnecting')
    if payload['operation']=='health':return {'generation':'e0' if node=='de' else 'x0','side':'entry' if node=='de' else 'exit','mode':'reverse','success':True,'serviceActive':True,'listenersVerified':True,'peerTlsVerified':True}
    return True
   with patch.object(p,'tunnel_peer_call',side_effect=remote),patch.object(p,'audit'):
    self.assertTrue(p.recover_pending_tunnel_edit())
   self.assertEqual(calls,['restore','health','health','health','registry','registry'])
   self.assertEqual(p.load('tunnel-edit-pending.json'),{})
if __name__=='__main__':unittest.main()
