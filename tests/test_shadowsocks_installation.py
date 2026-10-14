import base64,pathlib,socket,sys,tempfile,unittest
from unittest.mock import patch
from socket_fixture import reserved_port_pair
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
import provision

class ShadowsocksInstallationHealth(unittest.TestCase):
    def test_occupied_udp_port_rejects_installation_even_when_tcp_is_free(self):
        with reserved_port_pair() as (port,tcp,udp):
            tcp.close()
            with self.assertRaisesRegex(RuntimeError,'already used'):
                provision.check_installation_ports({'shadowsocks-2022':port})

    def test_free_tcp_and_udp_port_is_accepted(self):
        with reserved_port_pair() as (port,tcp,udp):
            pass
        provision.check_installation_ports({'shadowsocks-2022':port})

    def test_initial_configuration_has_persistent_key_and_tcp_udp(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(provision,'ROOT',pathlib.Path(tmp)):
            draft={'selectedProtocolIds':['shadowsocks-2022'],'ports':{'shadowsocks-2022':8388},'webPanel':{'domain':''}}
            first=provision.xray_config(draft)['inbounds'][0]
            second=provision.xray_config(draft)['inbounds'][0]
            self.assertEqual(first,second)
            self.assertEqual(first['protocol'],'shadowsocks')
            self.assertEqual(first['settings']['network'],'tcp,udp')
            self.assertEqual(len(base64.b64decode(first['settings']['password'])),16)
            self.assertEqual(first['settings']['clients'],[])
