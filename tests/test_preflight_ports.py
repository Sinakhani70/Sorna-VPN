import importlib.util,pathlib,socket,unittest,tempfile,json
from unittest.mock import patch
from socket_fixture import reserved_port_pair
spec=importlib.util.spec_from_file_location('ports_preflight',pathlib.Path(__file__).parents[1]/'remote/preflight.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class PreflightPortsTests(unittest.TestCase):
    def installed_fixture(self,root):
        (root/'etc/sorna').mkdir(parents=True);(root/'run/systemd/system').mkdir(parents=True)
        (root/'etc/os-release').write_text('ID=ubuntu\nVERSION_ID="24.04"')
        (root/'etc/sorna/settings.json').write_text(json.dumps({'ports':{'vless-reality':18443},'panelPort':18445}))

    def test_installed_node_checks_only_new_protocol_ports(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(p.os,'geteuid',return_value=0,create=True),patch.object(p.platform,'machine',return_value='x86_64'):
            root=pathlib.Path(folder);self.installed_fixture(root)
            with patch.object(p,'inspect_ports',return_value=[]) as inspect:
                p.inspect_server(root,{'vless-reality':18443,'panel':18445,'shadowsocks-2022':8388})
                inspect.assert_called_once_with({'shadowsocks-2022':8388})

    def test_resume_skips_owned_ports_but_rejects_different_requested_upgrade(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(p.os,'geteuid',return_value=0,create=True),patch.object(p.platform,'machine',return_value='x86_64'):
            root=pathlib.Path(folder);self.installed_fixture(root)
            (root/'etc/sorna/protocol-additions.json').write_text(json.dumps({'newAssignments':{'ports':{'vless-reality':18443,'shadowsocks-2022':8388},'panelPort':18445}}))
            with patch.object(p,'inspect_ports') as inspect:
                p.inspect_server(root,{'vless-reality':18443,'panel':18445,'shadowsocks-2022':8388})
                inspect.assert_not_called()
                with self.assertRaisesRegex(ValueError,'recorded protocol addition'):p.inspect_server(root,{'vless-reality':18443,'panel':18445,'shadowsocks-2022':8389})

    def test_occupied_tcp_is_rejected_before_updates(self):
        with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as occupied:
            occupied.bind(('0.0.0.0',0));occupied.listen()
            with self.assertRaisesRegex(ValueError,'package updates have not started'):
                p.inspect_ports({'panel':occupied.getsockname()[1]})

    def test_shadowsocks_checks_udp_even_when_tcp_is_free(self):
        with reserved_port_pair() as (port,tcp,occupied):
            tcp.close()
            with self.assertRaisesRegex(ValueError,'/udp'):
                p.inspect_ports({'shadowsocks-2022':port})

    def test_udp_protocol_is_not_blocked_by_tcp_on_same_number(self):
        with reserved_port_pair() as (port,occupied,udp):
            udp.close()
            result=p.inspect_ports({'wireguard':port})
            self.assertEqual(result,[{'protocol':'wireguard','port':port,'transport':'udp'}])

    def test_invalid_ports_are_rejected_before_opening_sockets(self):
        for ports in [{},{'panel':True},{'panel':0},{'unknown':443},[]]:
            with patch.object(p.socket,'socket') as opened,self.assertRaises(ValueError):p.inspect_ports(ports)
            opened.assert_not_called()

if __name__=='__main__':unittest.main()
