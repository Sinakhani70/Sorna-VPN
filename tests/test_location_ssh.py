import base64,hashlib,json,pathlib,sys,tempfile,unittest
from types import SimpleNamespace
from unittest.mock import Mock,patch
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
import control_plane as p

class LocationSshTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=patch.object(p,'ROOT',pathlib.Path(self.tmp.name));self.root.start()
        p.save('settings.json',{'nodeId':'main'});self.raw=b'fake-ssh-key'
        self.pin='SHA256:'+base64.b64encode(hashlib.sha256(self.raw).digest()).decode().rstrip('=')
        self.request={'ip':'91.107.186.66','sshPort':22,'sshUsername':'root','sshPassword':'temporary-password','fingerprint':self.pin}
        self.key=Mock();self.key.asbytes.return_value=self.raw;self.key.get_name.return_value='ssh-ed25519';self.key.get_base64.return_value=base64.b64encode(self.raw).decode()
        self.transport=Mock();self.transport.get_remote_server_key.return_value=self.key
        self.transport.open_session.side_effect=self.channel
        self.socket=Mock();self.modules=patch.dict(sys.modules,{'paramiko':SimpleNamespace(Transport=lambda _:self.transport)});self.modules.start()
        self.network=patch.object(p.socket,'create_connection',return_value=self.socket);self.network.start()
        self.calls=[];self.responses={}
    def tearDown(self):self.network.stop();self.modules.stop();self.root.stop();self.tmp.cleanup()
    def channel(self,**kwargs):
        channel=Mock();data=[]
        def send(raw):
            request=json.loads(raw);self.calls.append(request['method'])
            result={'nodeId':'germany'} if request['method']=='getNodeIdentity' else [{'id':'germany','name':'Germany','status':'healthy'}] if request['method']=='getLocalServerInventory' else {'success':True,'nodeId':'germany'}
            result=self.responses.get(request['method'],result)
            data.append(json.dumps({'result':result}).encode())
        channel.sendall.side_effect=send;channel.recv_ready.side_effect=lambda:bool(data);channel.recv.side_effect=lambda _:data.pop(0)
        channel.recv_stderr_ready.return_value=False;channel.exit_status_ready.return_value=True;channel.recv_exit_status.return_value=0
        return channel
    def test_host_mismatch_never_sends_password_and_closes_connection(self):
        with self.assertRaisesRegex(ValueError,'password was not sent'):p.node_ssh_request({**self.request,'fingerprint':'SHA256:'+'A'*43})
        self.transport.auth_password.assert_not_called();self.transport.close.assert_called_once();self.socket.close.assert_called_once()
    def test_probe_reads_identity_and_real_service_inventory_without_registration(self):
        result=p.node_ssh_request(self.request)
        self.assertTrue(result['success']);self.assertEqual(result['nodeId'],'germany')
        self.assertEqual(self.calls,['getNodeIdentity','getLocalServerInventory']);self.assertFalse((p.ROOT/'inventory-peers.json').exists())
    def test_existing_node_repairs_both_restricted_delegations_without_duplicate_registry(self):
        peer={'nodeId':'germany','host':self.request['ip'],'port':22,'username':'root','hostKey':'ssh-ed25519 '+self.key.get_base64()}
        p.save('inventory-peers.json',[peer])
        with patch.object(p,'inventory_key',return_value={'publicKey':'public'}) as keys,patch.object(p,'configure_inventory_peers') as configure:
            result=p.node_ssh_request(self.request,True)
        self.assertTrue(result['alreadyRegistered']);self.assertEqual(self.calls[-2:],['authorizeInventory','authorizeTunnelManagement']);self.assertEqual(p.load('inventory-peers.json'),[peer])
        self.assertEqual([call.kwargs['tunnel'] for call in keys.call_args_list],[False,True]);configure.assert_not_called()
    def test_registration_preserves_peers_and_never_persists_password(self):
        peer={'nodeId':'other','host':'192.0.2.2','port':22,'username':'root','hostKey':'old','display':{}}
        p.save('inventory-peers.json',[peer])
        with patch.object(p,'inventory_key',return_value={'publicKey':'public'}),patch.object(p,'configure_inventory_peers',return_value={'success':True}) as configure,patch.object(p,'audit'):
            result=p.node_ssh_request(self.request,True)
        self.assertFalse(result['alreadyRegistered']);self.assertIn('authorizeInventory',self.calls)
        registered=configure.call_args.args[0];self.assertEqual(registered[0]['nodeId'],'other');self.assertEqual(registered[1]['nodeId'],'germany')
        self.assertNotIn(self.request['sshPassword'],json.dumps(registered))
        self.assertIn('authorizeTunnelManagement',self.calls)

    def test_failed_tunnel_delegation_does_not_publish_node(self):
        for response in [{'success':False,'nodeId':'germany'},{'success':True,'nodeId':'other'},None]:
            self.calls=[];self.responses={'authorizeTunnelManagement':response}
            with self.subTest(response=response),patch.object(p,'inventory_key',return_value={'publicKey':'public'}),patch.object(p,'configure_inventory_peers') as configure:
                with self.assertRaisesRegex(ValueError,'delegation was not acknowledged'):
                    p.node_ssh_request(self.request,True)
                configure.assert_not_called()
            self.assertFalse((p.ROOT/'inventory-peers.json').exists())

    def test_existing_endpoint_mismatch_never_changes_delegation(self):
        p.save('inventory-peers.json',[{'nodeId':'germany','host':self.request['ip'],'port':22,'username':'root','hostKey':'different'}])
        with patch.object(p,'inventory_key') as keys:
            with self.assertRaisesRegex(ValueError,'different SSH settings'):p.node_ssh_request(self.request,True)
        keys.assert_not_called();self.assertNotIn('authorizeInventory',self.calls)
    def test_invalid_request_is_rejected_before_network(self):
        for change in [{'sshPort':0},{'fingerprint':''},{'ip':'-bad'},{'sshPassword':''}]:
            with self.assertRaises(ValueError):p.node_ssh_request({**self.request,**change})
        self.network.target.create_connection.assert_not_called()

if __name__=='__main__':unittest.main()
