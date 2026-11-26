"""Reinstalling the same deployment must retain custom inbound ownership/routes."""
import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('registry_reinstall_provision',pathlib.Path(__file__).parents[1]/'remote/provision.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class PanelReinstallRegistry(unittest.TestCase):
    def test_custom_inbound_and_tunnel_binding_survive_same_assignment_reinstall(self):
        self.check_reinstall(False)

    def test_disabled_custom_inbound_binding_survives_reinstall(self):
        self.check_reinstall(True)

    def test_panel_domain_with_nginx_directives_is_rejected_before_config_write(self):
        for bad in ['evil.example; include /etc/passwd','a.example\nlisten 1','not a domain','x_y.example']:
            with tempfile.TemporaryDirectory() as folder:
                root=pathlib.Path(folder)
                (root/'settings.json').write_text(json.dumps({'ports':{'vless-reality':18443},'selectedProtocolIds':['vless-reality']}))
                (root/'xray.json').write_text(json.dumps({'inbounds':[{'tag':'vless-reality'}]}))
                (root/'disabled-inbounds.json').write_text('[]')
                real_path=type(root)
                def redirect(value):return root/'web' if str(value)=='/var/www/sorna' else real_path(value)
                draft={'controlPlaneSource':'fixture','provisionSource':'fixture','ports':{'vless-reality':18443},'selectedProtocolIds':['vless-reality'],'dns':{},'mainServer':{'ip':'192.0.2.1'},'webPanel':{'username':'admin','password':'fixture-password','port':18445,'domain':bad,'enableTls':False}}
                with patch.object(p,'ROOT',root),patch.object(p.pathlib,'Path',side_effect=redirect),patch.object(p,'write') as writer,patch.object(p,'run'),patch.object(p,'unit'):
                    with self.assertRaises(ValueError):p.panel(draft)
                self.assertFalse([c for c in writer.call_args_list if c.args[0]=='/etc/nginx/conf.d/sorna.conf'])

    def test_plain_http_on_the_tls_port_is_redirected_to_https_only_when_tls_is_enabled(self):
        for tls,domain in [(True,'panel.example.com'),(False,'')]:
            with tempfile.TemporaryDirectory() as folder:
                root=pathlib.Path(folder)
                (root/'settings.json').write_text(json.dumps({'ports':{'vless-reality':18443},'selectedProtocolIds':['vless-reality']}))
                (root/'xray.json').write_text(json.dumps({'inbounds':[{'tag':'vless-reality'}]}))
                (root/'disabled-inbounds.json').write_text('[]')
                real_path=type(root)
                def redirect(value):return root/'web' if str(value)=='/var/www/sorna' else real_path(value)
                draft={'controlPlaneSource':'fixture','provisionSource':'fixture','ports':{'vless-reality':18443},'selectedProtocolIds':['vless-reality'],'dns':{},'mainServer':{'ip':'192.0.2.1'},'webPanel':{'username':'admin','password':'fixture-password','port':18445,'domain':domain,'enableTls':tls}}
                with patch.object(p,'ROOT',root),patch.object(p.pathlib,'Path',side_effect=redirect),patch.object(p,'write') as writer,patch.object(p,'run'),patch.object(p,'unit'):
                    p.panel(draft)
                nginx=next(call.args[1] for call in writer.call_args_list if call.args[0]=='/etc/nginx/conf.d/sorna.conf')
                self.assertEqual('error_page 497 =301 https://$host:$server_port$request_uri;' in nginx,tls)

    def check_reinstall(self,disabled):
        with tempfile.TemporaryDirectory() as folder:
            root=pathlib.Path(folder)
            registry={'custom-vmess':{'remark':'Existing customer listener','createdAt':'2026-10-01T00:00:00Z','udp':False}}
            previous={'ports':{'vless-reality':18443},'selectedProtocolIds':['vless-reality'],'customXrayInbounds':registry,'xrayInboundTunnels':{'vless-reality':'builtin-route','custom-vmess':'custom-route','deleted-custom':'obsolete-route'}}
            (root/'settings.json').write_text(json.dumps(previous))
            custom={'tag':'custom-vmess','protocol':'vmess','port':19876}
            (root/'xray.json').write_text(json.dumps({'inbounds':[{'tag':'vless-reality'}]+([] if disabled else [custom])}))
            (root/'disabled-inbounds.json').write_text(json.dumps([custom] if disabled else []))
            real_path=type(root)
            def redirect(value):return root/'web' if str(value)=='/var/www/sorna' else real_path(value)
            draft={'controlPlaneSource':'fixture','provisionSource':'fixture','ports':previous['ports'],'selectedProtocolIds':previous['selectedProtocolIds'],'dns':{},'mainServer':{'ip':'192.0.2.1'},'webPanel':{'username':'admin','password':'fixture-password','port':18445,'domain':'','enableTls':False}}
            with patch.object(p,'ROOT',root),patch.object(p.pathlib,'Path',side_effect=redirect),patch.object(p,'write') as writer,patch.object(p,'run'),patch.object(p,'unit'):
                p.panel(draft)
            saved=json.loads(next(call.args[1] for call in writer.call_args_list if call.args[0]==root/'settings.json'))
            self.assertEqual(saved.get('customXrayInbounds'),registry,'Custom inbound ownership must not disappear on reinstall')
            self.assertEqual(saved['xrayInboundTunnels'],{'vless-reality':'builtin-route','custom-vmess':'custom-route'})
            nginx=next(call.args[1] for call in writer.call_args_list if call.args[0]=='/etc/nginx/conf.d/sorna.conf')
            self.assertIn('proxy_set_header X-Real-IP $remote_addr;',nginx)

class QuietServerTest(unittest.TestCase):
    def test_client_disconnects_are_silent_but_real_errors_are_still_reported(self):
        cspec=importlib.util.spec_from_file_location('quiet_server_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
        plane=importlib.util.module_from_spec(cspec);cspec.loader.exec_module(plane)
        server=plane.QuietServer.__new__(plane.QuietServer)
        for error in (BrokenPipeError(),ConnectionResetError()):
            try:raise error
            except Exception:
                with patch.object(plane.http.server.ThreadingHTTPServer,'handle_error') as base:
                    server.handle_error(None,('127.0.0.1',1))
                    base.assert_not_called()
        try:raise ValueError('real failure')
        except Exception:
            with patch.object(plane.http.server.ThreadingHTTPServer,'handle_error') as base:
                server.handle_error(None,('127.0.0.1',1))
                base.assert_called_once()

if __name__=='__main__':unittest.main()
