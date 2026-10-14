import pathlib,sys,unittest
from urllib.parse import urlsplit,unquote,parse_qs
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
import additional_protocols as p

class AdditionalProtocolHealth(unittest.TestCase):
    def test_shadowsocks_2022_identity_matches_export(self):
        for method in p.SS2022:
            server=p.shadowsocks_key(method);user=p.shadowsocks_key(method)
            self.assertEqual(p.shadowsocks_user(method,user,'account')['password'],user)
            uri=urlsplit(p.shadowsocks_uri('2001:db8::1',18446,method,server,user,'کاربر'))
            self.assertEqual(unquote(uri.username),method)
            self.assertEqual(unquote(uri.password),server+':'+user)
            self.assertEqual(uri.port,18446)
    def test_hysteria_tls_userpass_and_link_match(self):
        config=p.hysteria_config(18447,'vpn.example.org',{'account':'secret:/+@'},'s'*32)
        self.assertEqual(config['auth']['userpass']['account'],'secret:/+@')
        self.assertEqual(config['trafficStats']['listen'],'127.0.0.1:8093')
        uri=urlsplit(p.hysteria_uri('192.0.2.1',18447,'account','secret:/+@','vpn.example.org','کاربر'))
        self.assertEqual(unquote(uri.username),'account:secret:/+@')
        self.assertEqual(parse_qs(uri.query),{'sni':['vpn.example.org']})
        self.assertNotIn('insecure',uri.query)
