import pathlib
import sys
import socket
import secrets
import unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
import provision as p

class UdpInstallationHealth(unittest.TestCase):
    def test_real_udp_port_collision_is_rejected_for_wireguard_and_hysteria(self):
        for protocol in ['wireguard','hysteria2']:
            with self.subTest(protocol=protocol),socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as listener:
                listener.bind(('0.0.0.0',0))
                with self.assertRaisesRegex(RuntimeError,'already used'):
                    p.check_installation_ports({protocol:listener.getsockname()[1]})

    def test_tcp_socket_does_not_falsely_block_udp_only_protocol_installation(self):
        for protocol in ['wireguard','hysteria2']:
            with self.subTest(protocol=protocol):
                for _ in range(200):
                    with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as listener,socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as udp:
                        port=1024+secrets.randbelow(64512)
                        try:
                            listener.bind(('0.0.0.0',port));udp.bind(('0.0.0.0',port))
                        except OSError:continue
                        udp.close();listener.listen()
                        p.check_installation_ports({protocol:port})
                        break
                else:raise RuntimeError('No free shared TCP/UDP test port')

    def test_udp_listener_must_match_service_pid_and_port(self):
        for pid,socket_pid,port in [('123','123',8388),('123','456',8388),('0','123',8388),('123','123',8389)]:
            with self.subTest(pid=pid,socket_pid=socket_pid,port=port):
                def run(args):
                    if '--property=MainPID' in args:return pid
                    return f'UNCONN 0 0 [::]:{port} [::]:* users:(("xray",pid={socket_pid},fd=7))' if args[0]=='ss' else ''
                with patch.object(p,'run',side_effect=run):
                    if pid==socket_pid and port==8388:p.check_udp_service_listener('sorna-xray',8388,timeout=0)
                    else:
                        with self.assertRaisesRegex(RuntimeError,'UDP listener'):
                            p.check_udp_service_listener('sorna-xray',8388,timeout=0)

    def test_udp_binding_can_become_ready_after_service_activation(self):
        probes=[]
        def run(args):
            if '--property=MainPID' in args:return '123'
            if args[0]=='ss':
                probes.append(True)
                return '' if len(probes)==1 else 'UNCONN 0 0 0.0.0.0:8444 0.0.0.0:* users:(("hysteria",pid=123,fd=7))'
            return ''
        with patch.object(p,'run',side_effect=run),patch.object(p.time,'sleep') as sleep:
            p.check_udp_service_listener('sorna-hysteria',8444)
        self.assertEqual(len(probes),2);sleep.assert_called_once()

    def test_inactive_service_does_not_report_health(self):
        with patch.object(p,'run',side_effect=RuntimeError('inactive')):
            with self.assertRaisesRegex(RuntimeError,'inactive'):
                p.check_udp_service_listener('sorna-hysteria',8444,timeout=0)

if __name__=='__main__':unittest.main()
