import importlib.util
import pathlib
import unittest

spec=importlib.util.spec_from_file_location('tunnel_config',pathlib.Path(__file__).parents[1]/'remote/tunnel_config.py')
tunnel=importlib.util.module_from_spec(spec);spec.loader.exec_module(tunnel)

class TunnelConfigurationTests(unittest.TestCase):
    def test_reserved_protocol_types_cannot_change_transport(self):
        for mode in ['standard','reverse']:
            for tag,kind in [('hysteria2','vmess'),('shadowsocks-2022','vless'),('vless-reality','shadowsocks'),('trojan-tls','vmess')]:
                with self.subTest(mode=mode,tag=tag),self.assertRaisesRegex(ValueError,'Conflicting relay protocol type'):
                    tunnel.configurations(mode,'192.0.2.1','192.0.2.2',24443,{tag:28388},protocol_types={tag:kind})

    def test_generated_service_names_must_be_unique(self):
        for mode in ['standard','reverse']:
            with self.subTest(mode=mode),self.assertRaisesRegex(ValueError,'Conflicting relay service names'):
                tunnel.configurations(mode,'192.0.2.1','192.0.2.2',24443,{'custom':28388,'custom-tcp':28389},protocol_types={'custom':'shadowsocks','custom-tcp':'vmess'})

    def test_custom_shadowsocks_identity_forwards_both_transports(self):
        for mode in ['standard','reverse']:
            configs=tunnel.configurations(mode,'192.0.2.1','192.0.2.2',24443,{'ss-custom':28388},{'ss-custom':8388},{'ss-custom':'shadowsocks'})
            services=configs['entry' if mode=='standard' else 'exit']['services']
            self.assertEqual(len(services),2)
            self.assertEqual([row['listener']['type'] for row in services],['tcp','udp'] if mode=='standard' else ['rtcp','rudp'])
            self.assertEqual(len({row['name'] for row in services}),2)

    def test_shadowsocks_tcp_udp_and_hysteria_udp_in_both_modes(self):
        for mode in ['standard','reverse']:
            configs=tunnel.configurations(mode,'192.0.2.1','192.0.2.2',24443,{'shadowsocks-2022':28388,'hysteria2':28444},{'shadowsocks-2022':8388,'hysteria2':8444})
            client=configs['entry' if mode=='standard' else 'exit']
            services=client['services']
            prefix='' if mode=='standard' else 'r'
            self.assertEqual([row['listener']['type'] for row in services],[prefix+'tcp',prefix+'udp',prefix+'udp'])
            self.assertEqual(len({row['name'] for row in services}),3)
            self.assertEqual([row['addr'] for row in services],['0.0.0.0:28388','0.0.0.0:28388','0.0.0.0:28444'])
            self.assertEqual([row['forwarder']['nodes'][0]['addr'] for row in services],['127.0.0.1:8388','127.0.0.1:8388','127.0.0.1:8444'])

    def test_explicit_custom_xray_tags_in_both_directions(self):
        for mode in ['standard','reverse']:
            configs=tunnel.configurations(mode,'192.0.2.1','192.0.2.2',24443,{'custom-vmess':28080},{'custom-vmess':18080},{'custom-vmess':'vmess'})
            service=configs['entry' if mode=='standard' else 'exit']['services'][0]
            self.assertEqual(service['forwarder']['nodes'][0]['addr'],'127.0.0.1:18080')
            self.assertEqual(service['listener']['type'],'tcp' if mode=='standard' else 'rtcp')
        for tag,kind in [('unknown','udp'),('bad\nname','vmess'),('wireguard','vmess')]:
            with self.subTest(tag=tag),self.assertRaises(ValueError):
                tunnel.configurations('standard','192.0.2.1','192.0.2.2',24443,{tag:28080},protocol_types={tag:kind})

    def test_separate_public_ports_forward_to_existing_services_in_both_modes(self):
        for mode in ['standard','reverse']:
            configs=tunnel.configurations(mode,'192.0.2.1','192.0.2.2',24443,{'vless-reality':28443,'wireguard':51821},{'vless-reality':18443,'wireguard':51820})
            client=configs['entry' if mode=='standard' else 'exit']
            self.assertEqual([row['addr'] for row in client['services']],['0.0.0.0:28443','0.0.0.0:51821'])
            self.assertEqual([row['forwarder']['nodes'][0]['addr'] for row in client['services']],['127.0.0.1:18443','127.0.0.1:51820'])
        with self.assertRaises(ValueError):
            tunnel.configurations('standard','192.0.2.1','192.0.2.2',24443,{'wireguard':51821},{'wireguard':'51820'})
    def test_both_directions_preserve_tcp_udp_ports_and_tls_verification(self):
        for mode in ['standard','reverse']:
            configs=tunnel.configurations(mode,'192.0.2.10','2001:db8::10',28443,{'vless-reality':443,'wireguard':51820})
            client=configs['entry' if mode=='standard' else 'exit'];server=configs['exit' if mode=='standard' else 'entry']
            node=client['chains'][0]['hops'][0]['nodes'][0]
            self.assertEqual(node['dialer']['type'],'tls');self.assertTrue(node['dialer']['tls']['secure']);self.assertIn('caFile',node['dialer']['tls'])
            self.assertEqual(server['services'][0]['handler']['metadata']['bind'],mode=='reverse')
            self.assertEqual([s['addr'] for s in client['services']],['0.0.0.0:443','0.0.0.0:51820'])
            self.assertEqual(client['services'][1]['listener']['type'],'udp' if mode=='standard' else 'rudp')
            self.assertEqual(client['services'][1]['forwarder']['nodes'][0]['addr'],'127.0.0.1:51820')
            self.assertEqual(client['services'][1]['listener']['metadata']['readBufferSize'],65535)
    def test_rejects_conflicting_ports_and_configuration_injection(self):
        for mode,host,port,ports in [('bad','host',28443,{'wireguard':51820}),('standard','host\nother',28443,{'wireguard':51820}),('reverse','host',28443,{'wireguard':28443}),('standard','host',28443,{'unknown':1000})]:
            with self.subTest(mode=mode,host=host),self.assertRaises(ValueError):tunnel.configurations(mode,host,host,port,ports)
