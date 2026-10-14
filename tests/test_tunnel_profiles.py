import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

spec=importlib.util.spec_from_file_location('tunnel_profile_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)

class TunnelProfileTests(unittest.TestCase):
    def test_rewrites_only_forwarded_endpoints_and_preserves_identity_and_crypto(self):
        source={'clientId':'client','serverId':'main','serverHost':'192.0.2.1','name':'test','links':[{'tag':'vless-reality','uri':'vless://uuid@192.0.2.1:18443?pbk=key&sid=short&sni=example.com#label','port':18443}], 'wireguardConfig':'[Interface]\nPrivateKey = private\nMTU = 1280\n[Peer]\nPublicKey = public\nEndpoint = 192.0.2.1:51820\n','ssh':{'sshUsername':'user','sshPassword':'secret','sshPort':2222,'sshTransport':'tcp'}}
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            plane.save('settings.json',{'nodeId':'main','host':'192.0.2.1'})
            plane.save('inventory-peers.json',[{'nodeId':'entry','host':'2001:db8::2'}])
            plane.save('inventory-tunnels.json',[{'id':'bridge','entryServerId':'entry','exitServerId':'main','targetPorts':{'vless-reality':18443,'wireguard':51820},'ports':{'vless-reality':28443,'wireguard':51821}}])
            with patch.object(plane,'cluster_tunnel_inventory',return_value=[{'id':'bridge','status':'healthy'}]):
                [profile]=plane.tunnel_client_profiles([source])
            before=urlsplit(source['links'][0]['uri']);after=urlsplit(profile['links'][0]['uri'])
            self.assertEqual(after.hostname,'2001:db8::2');self.assertEqual(after.port,28443)
            self.assertEqual((after.username,after.query,after.fragment),(before.username,before.query,before.fragment))
            self.assertEqual(profile['wireguardConfig'],source['wireguardConfig'].replace('192.0.2.1:51820','[2001:db8::2]:51821'))
            self.assertNotIn('ssh',profile)
            self.assertEqual(source['links'][0]['port'],18443)
            with patch.object(plane,'cluster_tunnel_inventory',return_value=[{'id':'bridge','status':'healthy'}]):
                source['links'][0]['uri']=source['links'][0]['uri'].replace(':18443?',':19443?')
                with self.assertRaisesRegex(ValueError,'no longer matches'):plane.tunnel_client_profiles([source])
                source['links'][0]['uri']=source['links'][0]['uri'].replace(':19443?',':18443?')
            with patch.object(plane,'cluster_tunnel_inventory',return_value=[{'id':'bridge','status':'down'}]):
                self.assertEqual(plane.tunnel_client_profiles([source]),[])
