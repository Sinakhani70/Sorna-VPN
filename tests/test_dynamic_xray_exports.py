import base64,json,importlib.util,pathlib,tempfile,unittest
from unittest.mock import patch
from urllib.parse import urlsplit,parse_qs

spec=importlib.util.spec_from_file_location('dynamic_export_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class DynamicExports(unittest.TestCase):
    def test_builtin_shadowsocks_account_key_rotation_matches_share_link(self):
        from urllib.parse import unquote
        inbound={'tag':'shadowsocks-2022','protocol':'shadowsocks','port':8388,'settings':{'method':'2022-blake3-aes-128-gcm','password':base64.b64encode(b's'*16).decode(),'network':'tcp,udp'}}
        p.save('xray.json',{'inbounds':[inbound]})
        self.client.update(id='cli-0123456789abcdef',protocolIds=['shadowsocks-2022'],ssPassword=base64.b64encode(b'a'*16).decode())
        for key in [b'a'*16,b'b'*16]:
            self.client['ssPassword']=base64.b64encode(key).decode()
            self.assertEqual(p.shadowsocks_account(inbound,self.client)['password'],self.client['ssPassword'])
            uri=urlsplit(p.generated_xray_links(self.settings,self.client)[0]['uri'])
            self.assertEqual(unquote(uri.password),inbound['settings']['password']+':'+self.client['ssPassword'])
        self.client['ssPassword']=base64.b64encode(b'a'*32).decode()
        with self.assertRaisesRegex(ValueError,'account key length'):p.generated_xray_links(self.settings,self.client)

    def test_additional_protocol_relay_preserves_identity_tls_and_target_check(self):
        for uri in ['ss://method:server%3Auser@origin.example:8388#name','hysteria2://account%3Asecret@origin.example:8388?sni=cert.example#name']:
            rewritten=p.rewrite_xray_share_endpoint(uri,'2001:db8::2',28388,8388)
            original=urlsplit(uri);result=urlsplit(rewritten)
            self.assertEqual((result.hostname,result.port),('2001:db8::2',28388))
            self.assertEqual((result.username,result.password,result.query,result.fragment),(original.username,original.password,original.query,original.fragment))
            with self.assertRaisesRegex(ValueError,'target no longer matches'):
                p.rewrite_xray_share_endpoint(uri,'entry.example',28388,8389)

    def test_shadowsocks_2022_export_matches_runtime_identity(self):
        from urllib.parse import unquote
        for method,size in [('2022-blake3-aes-128-gcm',16),('2022-blake3-aes-256-gcm',32)]:
            inbound={'tag':'custom-listener','protocol':'shadowsocks','port':23456,'settings':{'method':method,'password':base64.b64encode(b's'*size).decode(),'network':'tcp,udp'}}
            self.client['id']='cli-0123456789abcdef'
            p.save('xray.json',{'inbounds':[inbound]})
            user=p.shadowsocks_account(inbound,self.client)
            link=p.generated_xray_links(self.settings,self.client)[0];uri=urlsplit(link['uri'])
            self.assertEqual(unquote(uri.password),inbound['settings']['password']+':'+user['password'])
            self.assertEqual(len(base64.b64decode(user['password'])),size)
            self.assertEqual(user,p.shadowsocks_account(inbound,self.client))
            self.assertEqual((uri.scheme,uri.hostname,uri.port),('ss','2001:db8::1',23456))
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=patch.object(p,'ROOT',pathlib.Path(self.tmp.name));self.root.start()
        self.settings={'host':'2001:db8::1','domain':'example.test','ports':{}}
        self.client={'protocolIds':['custom-listener'],'uuid':'test-uuid','trojanPassword':'p@ss:word','name':'Test user'}
    def tearDown(self):self.root.stop();self.tmp.cleanup()
    def export(self,stream,protocol='vless'):
        p.save('xray.json',{'inbounds':[{'tag':'custom-listener','protocol':protocol,'port':23456,'streamSettings':stream}]})
        return p.generated_xray_links(self.settings,self.client)[0]
    def test_custom_reality_uses_installed_key_short_id_port_and_ipv6(self):
        with patch.object(p,'command',return_value='Password: public-key\n') as command:
            link=self.export({'security':'reality','network':'tcp','realitySettings':{'privateKey':'listener-key','shortIds':['beef'],'serverNames':['front.example']}})
        uri=urlsplit(link['uri']);query=parse_qs(uri.query)
        self.assertEqual((uri.hostname,uri.port,uri.username),('2001:db8::1',23456,'test-uuid'))
        self.assertEqual(query['pbk'],['public-key']);self.assertEqual(query['sid'],['beef'])
        self.assertEqual(query['sni'],['front.example']);self.assertEqual(query['flow'],['xtls-rprx-vision'])
        command.assert_called_once_with(['/usr/local/bin/xray','x25519','-i','listener-key'])
        self.assertFalse((p.ROOT/'reality-private.key').exists())
    def test_custom_trojan_ws_uses_password_and_transport(self):
        link=self.export({'network':'ws','security':'tls','wsSettings':{'path':'/path?ed=2560','host':'cdn.example'},'tlsSettings':{'serverName':'tls.example','alpn':['http/1.1']}},'trojan')
        uri=urlsplit(link['uri']);query=parse_qs(uri.query)
        self.assertEqual(uri.scheme,'trojan');self.assertEqual(uri.username,'p%40ss%3Aword')
        self.assertEqual(query['path'],['/path?ed=2560']);self.assertEqual(query['host'],['cdn.example'])
        self.assertEqual(query['sni'],['tls.example']);self.assertNotIn('encryption',query)
    def test_grpc_exports_service_name_and_mode(self):
        link=self.export({'network':'grpc','security':'tls','grpcSettings':{'serviceName':'service/name','multiMode':True}})
        query=parse_qs(urlsplit(link['uri']).query)
        self.assertEqual(query['type'],['grpc']);self.assertEqual(query['serviceName'],['service/name']);self.assertEqual(query['mode'],['multi'])
    def test_default_custom_transport_has_no_fabricated_tls(self):
        query=parse_qs(urlsplit(self.export({})['uri']).query)
        self.assertEqual(query['security'],['none']);self.assertNotIn('sni',query)
    def test_vmess_share_profile_uses_actual_transport_identity_and_unicode(self):
        self.client['name']='آزمون'
        link=self.export({'network':'ws','security':'tls','wsSettings':{'path':'/actual','host':'ws.example'},'tlsSettings':{'serverName':'tls.example','alpn':['http/1.1']}},'vmess')
        value=json.loads(base64.b64decode(link['uri'][8:],validate=True))
        self.assertEqual((value['add'],value['port'],value['id'],value['ps']),('2001:db8::1','23456','test-uuid','آزمون'))
        self.assertEqual((value['aid'],value['scy'],value['net'],value['path']),('0','auto','ws','/actual'))
        self.assertEqual((value['tls'],value['sni'],value['host']),('tls','tls.example','ws.example'))
        self.assertEqual(value['insecure'],'0')
    def test_vmess_reality_is_rejected_before_exporting_invalid_profile(self):
        with self.assertRaisesRegex(ValueError,'VMess REALITY'):self.export({'security':'reality'},'vmess')
    def test_vmess_selected_tunnel_changes_only_endpoint_in_encoded_payload(self):
        direct=self.export({'network':'ws','security':'tls','wsSettings':{'path':'/preserve','host':'cdn.example'}},'vmess')
        before=json.loads(base64.b64decode(direct['uri'][8:]))
        self.settings['xrayInboundTunnels']={'custom-listener':'bridge'}
        p.save('inventory-peers.json',[{'nodeId':'entry','host':'198.51.100.9'}])
        tunnel={'id':'bridge','status':'healthy','reconnectState':'connected','serviceHealth':{'entry':True,'exit':True},'entryServerId':'entry','exitServerId':'main','ports':{'custom-listener':34567},'targetPorts':{'custom-listener':23456}}
        with patch.object(p,'cluster_tunnel_inventory',return_value=[tunnel]):
            routed=p.generated_xray_links(self.settings,self.client)[0]
        after=json.loads(base64.b64decode(routed['uri'][8:]))
        self.assertEqual(after,dict(before,add='198.51.100.9',port='34567'))
        self.assertEqual((routed['port'],routed['tunnelId']),(34567,'bridge'))
    def test_vmess_tunnel_rewrite_rejects_changed_target_and_invalid_payload(self):
        link=self.export({'network':'tcp'},'vmess')
        with self.assertRaisesRegex(ValueError,'target port'):p.rewrite_xray_share_endpoint(link['uri'],'entry.example',34567,9999)
        with self.assertRaisesRegex(ValueError,'Invalid VMess'):p.rewrite_xray_share_endpoint('vmess://invalid!','entry.example',34567,23456)
    def test_custom_reality_does_not_fall_back_to_another_listener_key(self):
        (p.ROOT/'reality-private.key').write_text('other-listener-key')
        with patch.object(p,'command') as command:
            with self.assertRaisesRegex(ValueError,'private key is missing'):self.export({'security':'reality'})
        command.assert_not_called()
    def test_unsupported_transport_does_not_produce_an_incorrect_uri(self):
        with self.assertRaisesRegex(ValueError,'cannot be exported'):self.export({'network':'xhttp'})
    def test_grpc_reality_does_not_advertise_tcp_vision_flow(self):
        with patch.object(p,'command',return_value='Password: public-key\n'):
            link=self.export({'network':'grpc','security':'reality','realitySettings':{'privateKey':'key','shortIds':['beef']}})
        self.assertNotIn('flow',parse_qs(urlsplit(link['uri']).query))
    def test_custom_reality_runtime_user_and_export_agree_on_flow(self):
        for network in ['tcp','grpc']:
            with self.subTest(network=network):
                p.save('settings.json',{'selectedProtocolIds':['custom-listener']})
                p.save('xray.json',{'inbounds':[{'tag':'custom-listener','protocol':'vless','port':23456,'settings':{'clients':[]},'streamSettings':{'network':network,'security':'reality'}}]})
                client=dict(self.client,status='ACTIVE',id='cli-'+'a'*16)
                with patch.object(p,'command'),patch.object(p,'collect_client_usage'):
                    p.apply_clients([client])
                user=p.load('xray.json')['inbounds'][0]['settings']['clients'][0]
                self.assertEqual(user.get('flow'), 'xtls-rprx-vision' if network=='tcp' else None)
                self.assertEqual(user['id'],client['uuid']);self.assertEqual(user['email'],client['id'])
