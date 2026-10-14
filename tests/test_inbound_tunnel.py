import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit
spec=importlib.util.spec_from_file_location('inbound_tunnel_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class InboundTunnelTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=patch.object(p,'ROOT',pathlib.Path(self.tmp.name));self.root.start()
        self.settings={'nodeId':'main','host':'main.example','domain':'tls.example','ports':{'vless-ws-tls':8443}}
        self.inbound={'tag':'vless-ws-tls','protocol':'vless','port':8443,'streamSettings':{'network':'ws'}}
        self.tunnel={'id':'bridge','entryServerId':'de','exitServerId':'main','status':'healthy','reconnectState':'connected','serviceHealth':{'entry':True,'exit':True},'ports':{'vless-ws-tls':28443},'targetPorts':{'vless-ws-tls':8443}}
        p.save('settings.json',self.settings);p.save('xray.json',{'inbounds':[self.inbound]});p.save('disabled-inbounds.json',[])
        p.save('inventory-peers.json',[{'nodeId':'de','host':'entry.example'}])
        self.client={'id':'client','name':'Test','uuid':'identity','protocolIds':['vless-ws-tls']}
    def tearDown(self):self.root.stop();self.tmp.cleanup()
    def test_reject_wrong_exit_port_and_disconnected_before_runtime(self):
        for change in [{'exitServerId':'de'},{'targetPorts':{'vless-ws-tls':999}},{'status':'degraded'},{'ports':{'trojan-tls':443}}]:
            with self.subTest(change=change),patch.object(p,'cluster_tunnel_inventory',return_value=[dict(self.tunnel,**change)]),patch.object(p,'command') as command:
                with self.assertRaises(ValueError):p.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'tunnelId':'bridge'}],self.settings)
                command.assert_not_called();self.assertEqual(p.load('settings.json'),self.settings)
    def test_persist_rewrite_and_canonical_bundle(self):
        with patch.object(p,'cluster_tunnel_inventory',return_value=[self.tunnel]),patch.object(p,'command'),patch.object(p,'audit'):
            p.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'tunnelId':'bridge'}],self.settings)
            settings=p.load('settings.json');link=p.generated_xray_links(settings,self.client)[0]
            uri=urlsplit(link['uri']);self.assertEqual((uri.hostname,uri.port,uri.username),('entry.example',28443,'identity'))
            direct=p.generated_xray_links(settings,self.client,False)[0];self.assertEqual(urlsplit(direct['uri']).hostname,'main.example')
            profile=p.downloadable_client_profile(settings,dict(self.client,serverIp='main.example',inboundLinks=[link]))
            self.assertEqual(profile['links'],[direct])
            p.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'tunnelId':''}],settings)
            self.assertEqual(p.load('settings.json')['xrayInboundTunnels'],{})
    def test_missing_route_does_not_silently_export_direct(self):
        with patch.object(p,'cluster_tunnel_inventory',return_value=[]):
            link=p.generated_xray_links(dict(self.settings,xrayInboundTunnels={'vless-ws-tls':'bridge'}),self.client)[0]
        self.assertEqual(link['uri'],'');self.assertIn('not connected',link['routeError'])
    def test_runtime_failure_rolls_back_route(self):
        calls=0
        def command(args,*rest):
            nonlocal calls
            if args==['systemctl','restart','sorna-xray']:
                calls+=1
                if calls==1:raise RuntimeError('restart failed')
        with patch.object(p,'cluster_tunnel_inventory',return_value=[self.tunnel]),patch.object(p,'command',side_effect=command):
            with self.assertRaises(RuntimeError):p.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'tunnelId':'bridge'}],self.settings)
        self.assertEqual(p.load('settings.json'),self.settings)
