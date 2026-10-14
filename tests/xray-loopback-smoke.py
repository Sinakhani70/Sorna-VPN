"""Exercise backend-generated routes through the official Windows Xray core.

Only loopback listeners/targets are used. Ubuntu service commands are not run.
"""
import http.server
import importlib.util
import json
import os
import pathlib
import socket
import struct
import subprocess
import tempfile
import threading
import time

ROOT=pathlib.Path(__file__).resolve().parents[1]
EXE=ROOT/'artifacts/xray-validation/runtime/xray.exe'
spec=importlib.util.spec_from_file_location('plane',ROOT/'remote/control_plane.py')
plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)

class Target(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.server.hits+=1
        self.send_response(200);self.end_headers();self.wfile.write(b'XRAY_LOOPBACK_TARGET')
    def log_message(self,*args):pass

def receive(sock,size):
    result=b''
    while len(result)<size:
        chunk=sock.recv(size-len(result))
        if not chunk:raise RuntimeError('Unexpected SOCKS EOF')
        result+=chunk
    return result

def request(proxy_port,target_port):
    with socket.create_connection(('127.0.0.1',proxy_port),timeout=5) as sock:
        sock.sendall(b'\x05\x01\x00')
        if receive(sock,2)!=b'\x05\x00':raise RuntimeError('SOCKS authentication negotiation failed')
        sock.sendall(b'\x05\x01\x00\x01'+socket.inet_aton('127.0.0.1')+struct.pack('!H',target_port))
        header=receive(sock,4)
        if header[1]!=0:return b''
        size=4 if header[3]==1 else 16 if header[3]==4 else receive(sock,1)[0]
        receive(sock,size+2)
        sock.sendall(b'GET / HTTP/1.0\r\nHost: localhost\r\n\r\n')
        response=b''
        try:
            while True:
                chunk=sock.recv(4096)
                if not chunk:break
                response+=chunk
        except (ConnectionResetError,ConnectionAbortedError):pass
        return response

def main():
    if not EXE.exists():raise RuntimeError('Official Xray Windows binary was not found')
    servers=[];process=None;upstream=None
    with tempfile.TemporaryDirectory(dir=ROOT/'artifacts/xray-validation') as tmp:
        try:
            for _ in range(2):
                server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Target);server.hits=0
                threading.Thread(target=server.serve_forever,daemon=True).start();servers.append(server)
            with socket.socket() as reservation:
                reservation.bind(('127.0.0.1',0));proxy_port=reservation.getsockname()[1]
            with socket.socket() as reservation:
                reservation.bind(('127.0.0.1',0));upstream_port=reservation.getsockname()[1]
            plane.ROOT=pathlib.Path(tmp)
            plane.save('settings.json',{})
            plane.save('xray.json',{'log':{'loglevel':'warning'},'inbounds':[{'tag':'loopback-test','listen':'127.0.0.1','port':proxy_port,'protocol':'socks','settings':{'auth':'noauth','udp':False}}],'outbounds':[{'tag':'direct','protocol':'freedom'},{'tag':'block','protocol':'blackhole'}]})
            def command(args,input=None):
                if args[0]=='/usr/local/bin/xray':
                    result=subprocess.run([str(EXE)]+args[1:],capture_output=True,text=True,timeout=15)
                    if result.returncode:raise RuntimeError(result.stderr+result.stdout)
                    return result.stdout
                if args[0]!='systemctl':raise RuntimeError('Unexpected command')
                return ''
            plane.command=command
            definitions=[{'tag':'proxy','protocol':'socks','enabled':True,'serverAddress':'127.0.0.1','serverPort':upstream_port,'settings':{'servers':[{'users':[{'user':'loopback-user','pass':'loopback-password'}]}]}},{'tag':'block','protocol':'blackhole','enabled':True}]
            plane.rpc('applyRoutingRules',[[{'id':'block','enabled':True,'action':'BLOCK','conditions':{'ips':['127.0.0.1'],'port':str(servers[1].server_port)}},{'id':'allow','enabled':True,'action':'OUTBOUND','targetOutboundTag':'proxy','conditions':{'network':'tcp'}}],definitions])
            config=plane.ROOT/'xray.json'
            upstream_config=plane.ROOT/'upstream.json'
            upstream_config.write_text(json.dumps({'log':{'loglevel':'warning'},'inbounds':[{'tag':'upstream','listen':'127.0.0.1','port':upstream_port,'protocol':'socks','settings':{'auth':'password','accounts':[{'user':'loopback-user','pass':'loopback-password'}]}}],'outbounds':[{'protocol':'freedom'}]}))
            with open(plane.ROOT/'runtime.log','w') as log:
                upstream=subprocess.Popen([str(EXE),'run','-config',str(upstream_config)],stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
                process=subprocess.Popen([str(EXE),'run','-config',str(config)],stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
                deadline=time.monotonic()+10
                for port in [upstream_port,proxy_port]:
                    while True:
                        if process.poll() is not None or upstream.poll() is not None:raise RuntimeError('Xray exited before readiness')
                        try:
                            with socket.create_connection(('127.0.0.1',port),timeout=.2):break
                        except OSError:
                            if time.monotonic()>deadline:raise RuntimeError('Xray readiness timeout')
                            time.sleep(.05)
                with socket.create_connection(('127.0.0.1',upstream_port),timeout=5) as sock:
                    sock.sendall(b'\x05\x01\x02')
                    if receive(sock,2)!=b'\x05\x02':raise RuntimeError('Upstream did not require credentials')
                    username=b'loopback-user';password=b'incorrect-password'
                    sock.sendall(b'\x01'+bytes([len(username)])+username+bytes([len(password)])+password)
                    if receive(sock,2)[1]==0:raise RuntimeError('Upstream accepted incorrect credentials')
                allowed=request(proxy_port,servers[0].server_port)
                blocked=request(proxy_port,servers[1].server_port)
                if b'XRAY_LOOPBACK_TARGET' not in allowed or servers[0].hits!=1:raise RuntimeError('Authenticated outbound did not reach target')
                if blocked or servers[1].hits:raise RuntimeError('Blocked route reached target')
                report={'result':'PASS','core':subprocess.check_output([str(EXE),'version'],text=True).splitlines()[0],'allowedTargetHits':servers[0].hits,'blockedTargetHits':servers[1].hits,'authenticatedSocksOutbound':True,'incorrectCredentialsRejected':True,'scope':'Two official Windows cores with actual loopback authenticated SOCKS/HTTP traffic; backend-generated outbound/routes; Ubuntu systemctl not executed'}
                (ROOT/'artifacts/xray-validation/loopback-result.json').write_text(json.dumps(report,indent=2))
                print(json.dumps(report))
        finally:
            for running in [process,upstream]:
                if running is not None and running.poll() is None:
                    running.terminate()
                    try:running.wait(timeout=10)
                    except subprocess.TimeoutExpired:running.kill();running.wait(timeout=5)
            for server in servers:server.shutdown();server.server_close()

if __name__=='__main__':main()
