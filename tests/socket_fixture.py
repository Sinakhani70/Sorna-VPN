"""Reserve an actually usable TCP/UDP pair, including on Windows."""
from contextlib import contextmanager
import secrets
import socket


@contextmanager
def reserved_port_pair():
    for _ in range(100):
        tcp=socket.socket(socket.AF_INET,socket.SOCK_STREAM)
        udp=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
        port=10000+secrets.randbelow(39000)
        try:
            tcp.bind(('0.0.0.0',port));tcp.listen()
            udp.bind(('0.0.0.0',port))
        except OSError:
            tcp.close();udp.close();continue
        try:
            yield port,tcp,udp
        finally:
            tcp.close();udp.close()
        return
    raise RuntimeError('No usable TCP/UDP test port found after 100 attempts')
