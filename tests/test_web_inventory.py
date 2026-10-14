import importlib.util
import pathlib
import tempfile
import unittest
import subprocess
import sys
import json
import threading
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('inventory_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)

class WebInventoryTests(unittest.TestCase):
    def test_peer_checks_run_concurrently_and_preserve_registry_order(self):
        barrier=threading.Barrier(2)
        def read(peer,servers_only=False):
            self.assertTrue(servers_only)
            barrier.wait(timeout=5)
            return {'servers':[{'id':peer['nodeId'],'status':'healthy'}]}
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            plane.save('inventory-peers.json',[{'nodeId':'first'},{'nodeId':'second'}])
            with patch.object(plane,'rpc',return_value=[{'id':'main'}]),patch.object(plane,'inventory_peer_read',side_effect=read):
                rows=plane.cluster_server_inventory()
        self.assertEqual([row['id'] for row in rows],['main','first','second'])
        self.assertTrue(all(row['status']=='healthy' for row in rows[1:]))

    def test_inventory_rejects_unbounded_peer_count_before_spawning(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            plane.save('inventory-peers.json',[{}]*13)
            with patch.object(plane,'rpc',return_value=[]),patch.object(plane,'ThreadPoolExecutor') as executor:
                with self.assertRaisesRegex(ValueError,'peer count'):plane.cluster_server_inventory()
            executor.assert_not_called()

    def test_worker_stdin_protocol_in_separate_process_without_ssh_environment(self):
        source=str(pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
        bootstrap=("import importlib.util,json,sys;"
                   f"s=importlib.util.spec_from_file_location('worker',{source!r});"
                   "p=importlib.util.module_from_spec(s);s.loader.exec_module(p);"
                   "p.rpc=lambda method,args:[{'id':'second'}];"
                   "p.local_tunnel_health=lambda:sys.exit('Unexpected tunnel probe');"
                   "p.local_tunnel_healths=lambda:sys.exit('Unexpected tunnel probes');"
                   "print(json.dumps(p.inventory_worker_request(sys.stdin.buffer.read(129))))")
        completed=subprocess.run([sys.executable,'-c',bootstrap],input=b'{"command":"sorna-inventory-servers"}',capture_output=True,timeout=10)
        self.assertEqual(completed.returncode,0,completed.stderr.decode())
        self.assertEqual(json.loads(completed.stdout),{'servers':[{'id':'second'}]})

    def test_server_inventory_does_not_run_tunnel_probes(self):
        with patch.object(plane,'rpc',return_value=[{'id':'second'}]),patch.object(plane,'local_tunnel_health',side_effect=AssertionError('slow probe')),patch.object(plane,'local_tunnel_healths',side_effect=AssertionError('slow probes')):
            self.assertEqual(plane.inventory_worker_result('sorna-inventory-servers'),{'servers':[{'id':'second'}]})

    def test_cluster_availability_requests_server_inventory_only(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            plane.save('inventory-peers.json',[{'nodeId':'second'}])
            with patch.object(plane,'rpc',return_value=[{'id':'main'}]),patch.object(plane,'inventory_peer_read',return_value={'servers':[{'id':'second'}]}) as read:
                self.assertEqual([row['id'] for row in plane.cluster_server_inventory()],['main','second'])
            read.assert_called_once_with({'nodeId':'second'},servers_only=True)

    def test_full_inventory_retains_tunnel_health(self):
        with patch.object(plane,'rpc',return_value=[]),patch.object(plane,'local_tunnel_health',return_value={'success':False}),patch.object(plane,'local_tunnel_healths',return_value={'one':{'success':True}}):
            result=plane.inventory_worker_result('sorna-inventory')
        self.assertEqual(result['tunnels'],{'one':{'success':True}})
        self.assertFalse(result['tunnel']['success'])

    def test_inventory_command_is_allowlisted(self):
        with patch.object(plane,'rpc',side_effect=AssertionError('must reject first')):
            with self.assertRaisesRegex(ValueError,'Restricted inventory'):
                plane.inventory_worker_result('arbitrary-command')

    def test_inventory_request_survives_missing_ssh_environment(self):
        with patch.object(plane,'inventory_worker_result',return_value={'servers':[]}) as result:
            plane.inventory_worker_request(b'{"command":"sorna-inventory-servers"}')
        result.assert_called_once_with('sorna-inventory-servers')

    def test_inventory_request_rejects_oversize_and_unknown_fields(self):
        for payload in [b'x'*129,b'[]',b'{"command":"sorna-inventory","extra":true}']:
            with self.subTest(payload=payload),patch.object(plane,'inventory_worker_result',side_effect=AssertionError('reject before inspection')):
                with self.assertRaises(ValueError):plane.inventory_worker_request(payload)

    def test_empty_inventory_request_preserves_existing_delegates(self):
        with patch.object(plane,'inventory_worker_result',return_value={}) as result:
            plane.inventory_worker_request(b'')
        result.assert_called_once_with('sorna-inventory')

    def test_server_peer_request_uses_dedicated_read_only_command(self):
        from types import SimpleNamespace
        with patch.object(plane.subprocess,'run',return_value=SimpleNamespace(returncode=0,stdout='{"servers":[{"id":"second"}]}')) as run:
            plane.inventory_peer_read({'nodeId':'second','port':22,'host':'192.0.2.2','username':'root'},servers_only=True)
        self.assertEqual(run.call_args.args[0][-1],'sorna-inventory-servers')
        self.assertEqual(run.call_args.kwargs['input'],'{"command": "sorna-inventory-servers"}')
        self.assertEqual(run.call_args.kwargs['timeout'],30)

    def test_two_tunnels_on_same_hosts_keep_health_and_target_metadata_separate(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            plane.save('settings.json',{'nodeId':'main'})
            definitions=[{'id':identifier,'managedInstanceId':identifier,'type':'standard','entryServerId':'second','exitServerId':'main','entryGeneration':identifier+'-entry','exitGeneration':identifier+'-exit'} for identifier in ['first','second']]
            plane.save('inventory-tunnels.json',definitions);plane.save('inventory-peers.json',[{'nodeId':'second'}])
            common={'success':True,'serviceActive':True,'listenersVerified':True,'peerTlsVerified':True,'mode':'standard'}
            local={row['id']:{**common,'side':'exit','generation':row['exitGeneration'],'targetPorts':{'wireguard':10000+index}} for index,row in enumerate(definitions)}
            remote={row['id']:{**common,'side':'entry','generation':row['entryGeneration'],'success':index==0} for index,row in enumerate(definitions)}
            with patch.object(plane,'local_tunnel_healths',return_value=local),patch.object(plane,'inventory_peer_read',return_value={'tunnels':remote,'tunnel':remote['first']}):
                rows=plane.cluster_tunnel_inventory()
            self.assertEqual([row['status'] for row in rows],['healthy','down'])
            self.assertEqual([row['targetPorts']['wireguard'] for row in rows],[10000,10001])
            self.assertFalse(rows[1]['serviceHealth']['entry'])

    def test_named_tunnel_never_falls_back_to_legacy_peer_health(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            plane.save('settings.json',{'nodeId':'main'})
            plane.save('inventory-tunnels.json',[{'id':'first','managedInstanceId':'first','type':'standard','entryServerId':'second','exitServerId':'main','entryGeneration':'entry','exitGeneration':'exit'}])
            plane.save('inventory-peers.json',[{'nodeId':'second'}])
            common={'success':True,'serviceActive':True,'listenersVerified':True,'peerTlsVerified':True,'mode':'standard'}
            for remote in [{'tunnel':{**common,'side':'entry','generation':'entry'}},{'tunnels':{},'tunnel':{**common,'side':'entry','generation':'entry'}}]:
                with patch.object(plane,'local_tunnel_healths',return_value={'first':{**common,'side':'exit','generation':'exit'}}),patch.object(plane,'inventory_peer_read',return_value=remote):
                    row=plane.cluster_tunnel_inventory()[0]
                self.assertEqual(row['status'],'down');self.assertFalse(row['serviceHealth']['entry'])

    def test_unreachable_peer_remains_visible_and_is_never_healthy(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            plane.save('inventory-peers.json',[{'nodeId':'second','host':'192.0.2.2','display':{'name':'Second'}}])
            with patch.object(plane,'rpc',return_value=[{'id':'main'}]),patch.object(plane,'inventory_peer_read',side_effect=OSError('unreachable')):
                rows=plane.cluster_server_inventory()
            self.assertEqual([row['id'] for row in rows],['main','second'])
            self.assertEqual(rows[1]['status'],'down')
            self.assertEqual(rows[1]['lastSeen'],'')

    def test_old_generation_cannot_be_reported_as_current_healthy_tunnel(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            plane.save('settings.json',{'nodeId':'main'})
            plane.save('inventory-tunnels.json',[{'id':'t','type':'standard','entryServerId':'second','exitServerId':'main','entryGeneration':'new-entry','exitGeneration':'new-exit'}])
            plane.save('inventory-peers.json',[{'nodeId':'second'}])
            common={'success':True,'serviceActive':True,'listenersVerified':True,'peerTlsVerified':True,'mode':'standard'}
            with patch.object(plane,'local_tunnel_health',return_value={**common,'side':'exit','generation':'new-exit'}),patch.object(plane,'inventory_peer_read',return_value={'tunnel':{**common,'side':'entry','generation':'old-entry'}}):
                row=plane.cluster_tunnel_inventory()[0]
            self.assertEqual(row['status'],'down')
            self.assertFalse(row['serviceHealth']['entry'])
            self.assertFalse(row['metricsAvailable'])

    def test_ssh_requires_pinned_host_key_and_bounded_read(self):
        from types import SimpleNamespace
        with patch.object(plane.subprocess,'run',return_value=SimpleNamespace(returncode=0,stdout='{"servers":[{"id":"unexpected"}]}')) as run:
            with self.assertRaisesRegex(ValueError,'identity mismatch'):
                plane.inventory_peer_read({'nodeId':'second','port':22,'host':'192.0.2.2','username':'root'})
        self.assertIn('StrictHostKeyChecking=yes',run.call_args.args[0])
        self.assertEqual(run.call_args.kwargs['timeout'],8)


class InventoryRegistrationTests(unittest.TestCase):
    def peer(self):
        import base64
        raw=b'\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20'+b'a'*32
        return {'nodeId':'second','host':'192.0.2.2','port':22,'username':'root','hostKey':'ssh-ed25519 '+base64.b64encode(raw).decode()}

    def test_failed_live_read_restores_previous_pins_and_registry(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            pins=pathlib.Path(folder)/'inventory_known_hosts';pins.write_text('previous pin')
            plane.save('inventory-peers.json',[{'nodeId':'previous'}])
            with patch.object(plane,'inventory_peer_read',side_effect=ValueError('identity mismatch')):
                with self.assertRaises(ValueError):plane.configure_inventory_peers([self.peer()],{'nodeId':'main'})
            self.assertEqual(pins.read_text(),'previous pin')
            self.assertEqual(plane.load('inventory-peers.json'),[{'nodeId':'previous'}])

    def test_rejects_host_key_injection_before_writing_pins(self):
        peer=self.peer();peer['hostKey']+='\nmalicious-host'
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            with self.assertRaises(ValueError):plane.configure_inventory_peers([peer],{'nodeId':'main'})
            self.assertFalse((pathlib.Path(folder)/'inventory_known_hosts').exists())

    def test_inventory_public_key_removes_openssh_comment(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            (pathlib.Path(folder)/'inventory_ed25519').write_text('test fixture')
            with patch.object(plane,'command',return_value='ssh-ed25519 AAAA management@host'):
                self.assertEqual(plane.inventory_key({'nodeId':'main'})['publicKey'],'ssh-ed25519 AAAA')

    def test_default_ssh_port_pins_bare_host_as_used_by_openssh(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            row={'name':'Second','country':'Germany','countryCode':'DE','role':'EXIT','ssh':{},'isExitEligible':True}
            with patch.object(plane,'inventory_peer_read',return_value={'servers':[row]}):
                self.assertEqual(plane.configure_inventory_peers([self.peer()],{'nodeId':'main'})['peerCount'],1)
            pins=(pathlib.Path(folder)/'inventory_known_hosts').read_text().splitlines()
            self.assertTrue(any(line.startswith('192.0.2.2 ssh-ed25519 ') for line in pins))
            self.assertTrue(any(line.startswith('[192.0.2.2]:22 ssh-ed25519 ') for line in pins))
