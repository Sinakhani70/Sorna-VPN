"""Real GOST TLS TCP/UDP loopback validation; no Ubuntu deployment implied."""
import importlib.util
import json
import pathlib
import socket
import subprocess
import tempfile
import threading
import time
from contextlib import nullcontext

ROOT=pathlib.Path(__file__).parents[1]
def module(name):
    spec=importlib.util.spec_from_file_location(name,ROOT/'remote'/f'{name}.py');result=importlib.util.module_from_spec(spec);spec.loader.exec_module(result);return result
config=module('tunnel_config');pki=module('tunnel_pki')

def port():
    with socket.socket() as sock:sock.bind(('127.0.0.1',0));return sock.getsockname()[1]

def main():
    credentials=pki.generate_credentials('C:/Program Files/Git/usr/bin/openssl.exe')
    results=[]
    for mode in ['standard','reverse']:
        relay,tcp_port,udp_port=port(),port(),port()
        tcp=socket.socket();tcp.bind(('127.0.0.1',0));tcp.listen();tcp.settimeout(.2)
        udp=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);udp.bind(('127.0.0.1',0));udp.settimeout(.2)
        stop=threading.Event();processes=[];files=[]
        def echo_tcp():
            while not stop.is_set():
                try:connection,_=tcp.accept()
                except socket.timeout:continue
                with connection:
                    connection.settimeout(2)
                    try:
                        data=connection.recv(4096)
                        if data:connection.sendall(data)
                    except OSError:pass
        def echo_udp():
            while not stop.is_set():
                try:data,address=udp.recvfrom(65535);udp.sendto(data,address)
                except socket.timeout:continue
        threads=[threading.Thread(target=echo_tcp),threading.Thread(target=echo_udp)]
        for thread in threads:thread.start()
        temporary=tempfile.TemporaryDirectory(prefix='sorna-gost-smoke-')
        try:
            with nullcontext(temporary.name) as temp:
                root=pathlib.Path(temp)
                configs=config.configurations(mode,'127.0.0.1','127.0.0.1',relay,{'vless-reality':tcp_port,'wireguard':udp_port})
                client_side='entry' if mode=='standard' else 'exit';server_side='exit' if mode=='standard' else 'entry'
                client=configs[client_side]
                client['services'][0]['forwarder']['nodes'][0]['addr']=f'127.0.0.1:{tcp.getsockname()[1]}'
                client['services'][1]['forwarder']['nodes'][0]['addr']=f'127.0.0.1:{udp.getsockname()[1]}'
                for side,role in [(server_side,'server'),(client_side,'client')]:
                    folder=root/side;folder.mkdir()
                    for key,name in [('certificate','cert.pem'),('privateKey','key.pem'),('ca','ca.pem')]: (folder/name).write_text(credentials[role][key])
                    def rewrite(value):
                        if isinstance(value,dict):
                            for key,item in value.items():
                                if key in ['certFile','keyFile','caFile']:value[key]=str(folder/pathlib.PurePosixPath(item).name)
                                else:rewrite(item)
                        elif isinstance(value,list):
                            for item in value:rewrite(item)
                    rewrite(configs[side]);path=folder/'gost.json';path.write_text(json.dumps(configs[side]))
                    log=open(folder/'gost.log','w+');files.append(log)
                    processes.append(subprocess.Popen([str(ROOT/'artifacts/tools/gost-3.3.0.exe'),'-C',str(path)],stdout=log,stderr=log))
                deadline=time.monotonic()+15;tcp_ok=udp_ok=False
                while time.monotonic()<deadline and not (tcp_ok and udp_ok):
                    if any(process.poll() is not None for process in processes):raise RuntimeError('GOST exited before traffic validation')
                    try:
                        with socket.create_connection(('127.0.0.1',tcp_port),timeout=.5) as probe:
                            probe.settimeout(.5);probe.sendall(b'sorna-tcp');tcp_ok=probe.recv(4096)==b'sorna-tcp'
                        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as probe:
                            probe.settimeout(.5);probe.sendto(b'sorna-udp',('127.0.0.1',udp_port));udp_ok=probe.recv(4096)==b'sorna-udp'
                    except OSError:time.sleep(.1)
                if not (tcp_ok and udp_ok):
                    for log in files:log.flush();log.seek(0);print(log.read()[-4000:])
                    raise RuntimeError(f'{mode} TCP/UDP validation failed')
                results.append({'mode':mode,'tcp':tcp_ok,'udp':udp_ok})
        finally:
            for process in processes:
                if process.poll() is None:process.terminate()
                process.wait(timeout=10)
            for log in files:log.close()
            stop.set()
            for thread in threads:thread.join(timeout=3)
            tcp.close();udp.close()
            temporary.cleanup()
    print(json.dumps(results))

if __name__=='__main__':main()
