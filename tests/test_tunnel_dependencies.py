import importlib.util,json,pathlib,tempfile,unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('dependency_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class TunnelDependencyTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name)
        self.patch=patch.object(p,'ROOT',self.root);self.patch.start()
        p.save('settings.json',{'nodeId':'main','xrayInboundTunnels':{'vless':'bridge'},'hysteriaTunnelId':'bridge'})
        p.save('inventory-tunnels.json',[{'id':'bridge','entryServerId':'de','exitServerId':'main'}])
    def tearDown(self):
        self.patch.stop();self.tmp.cleanup()
    def test_local_inspection_includes_inactive_dependencies_without_secrets(self):
        p.save('clients.json',[{'id':'c','name':'Client','status':'DISABLED','wgTunnelId':'bridge','sshPassword':'never-return-this'}])
        p.save('routing-state.json',{'rows':[{'id':'r','name':'Route','enabled':False,'targetTunnelId':'bridge'}]})
        p.save('outbound-state.json',{'definitions':[{'tag':'o','enabled':False,'targetTunnelId':'bridge','password':'another-secret'}]})
        before={f.name:f.read_bytes() for f in self.root.iterdir()}
        result=p.local_tunnel_dependencies('bridge')
        self.assertEqual({row['kind'] for row in result['dependencies']},{'wireguard-client','xray-inbound','hysteria-route','routing-rule','routing-outbound'})
        self.assertNotIn('secret',json.dumps(result));self.assertNotIn('never-return',json.dumps(result))
        self.assertEqual(before,{f.name:f.read_bytes() for f in self.root.iterdir()})
    def test_both_nodes_are_required_and_identity_is_checked(self):
        with patch.object(p,'tunnel_peer_call',side_effect=[{'nodeId':'de','dependencies':[]},{'nodeId':'main','dependencies':[]}]) as call:
            result=p.rpc('getTunnelDependencies',['bridge'])
            self.assertFalse(result['hasDependencies']);self.assertEqual(result['checkedNodes'],['de','main'])
            self.assertEqual(call.call_count,2)
        for response in [{'nodeId':'other','dependencies':[]},{'nodeId':'de','dependencies':[{'password':'secret'}]}]:
            with patch.object(p,'tunnel_peer_call',return_value=response),self.assertRaises(ValueError):p.cluster_tunnel_dependencies('bridge')
    def test_missing_peer_does_not_report_dependency_free(self):
        with patch.object(p,'tunnel_peer_call',side_effect=TimeoutError('unavailable')),self.assertRaises(TimeoutError):p.cluster_tunnel_dependencies('bridge')
    def test_rolled_back_null_routing_state_is_readable(self):
        p.save('routing-state.json',None);p.save('outbound-state.json',None)
        self.assertEqual(len(p.local_tunnel_dependencies('bridge')['dependencies']),2)
    def test_unknown_tunnel_never_contacts_peer(self):
        with patch.object(p,'tunnel_peer_call') as call,self.assertRaises(ValueError):p.cluster_tunnel_dependencies('unknown')
        call.assert_not_called()

if __name__=='__main__':unittest.main()
