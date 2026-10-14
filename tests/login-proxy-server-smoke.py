"""Candidate login against an isolated loopback nginx and disposable auth state."""
import hashlib,http.client,json,pathlib,secrets,socket,subprocess,sys,tempfile,threading,time,types
from unittest.mock import patch

def port():
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0));return listener.getsockname()[1]

def main():
    data=json.load(sys.stdin)
    plane=types.ModuleType('candidate_plane');exec(compile(data['controlPlaneSource'],'candidate_plane','exec'),plane.__dict__)
    provision=types.ModuleType('candidate_provision');exec(compile(data['provisionSource'],'candidate_provision','exec'),provision.__dict__)
    with tempfile.TemporaryDirectory(prefix='sorna-login-validation-',dir='/root') as folder:
        root=pathlib.Path(folder);plane.ROOT=root/'state';plane.ROOT.mkdir(mode=0o700)
        password=secrets.token_urlsafe(24);salt=secrets.token_hex(16)
        plane.save('auth.json',{'username':'fixture_admin','salt':salt,'hash':hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),600000).hex()})
        server=plane.http.server.ThreadingHTTPServer(('127.0.0.1',0),plane.Handler)
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        process=None
        def request(destination,passwordValue,forwarded):
            connection=http.client.HTTPConnection('127.0.0.1',destination,timeout=20)
            try:
                connection.request('POST','/api/login',json.dumps({'username':'fixture_admin','password':passwordValue}),{'Content-Type':'application/json','X-Real-IP':forwarded})
                response=connection.getresponse();response.read();return response.status
            finally:connection.close()
        try:
            direct=server.server_port;front=port();real_path=type(root)
            draft={'controlPlaneSource':'fixture','provisionSource':'fixture','ports':{},'selectedProtocolIds':[],'dns':{},'mainServer':{'ip':'127.0.0.1'},'webPanel':{'username':'fixture_admin','password':password,'port':front,'domain':'','enableTls':False}}
            def redirect(value):return root/'web' if str(value)=='/var/www/sorna' else real_path(value)
            with patch.object(provision,'ROOT',root/'captured'),patch.object(provision.pathlib,'Path',side_effect=redirect),patch.object(provision,'write') as writer,patch.object(provision,'run'),patch.object(provision,'unit'):
                provision.panel(draft)
            nginx=next(call.args[1] for call in writer.call_args_list if call.args[0]=='/etc/nginx/conf.d/sorna.conf')
            assert 'proxy_set_header X-Real-IP $remote_addr;' in nginx
            assert nginx.count(f'listen {front};')==1
            nginx=nginx.replace(f'listen {front};',f'listen 127.0.0.1:{front};').replace('http://127.0.0.1:8091',f'http://127.0.0.1:{direct}')
            configuration=root/'nginx.conf'
            configuration.write_text(f'user root; worker_processes 1; daemon off; pid {root}/nginx.pid; error_log {root}/error.log; events {{ worker_connections 32; }} http {{ access_log off; {nginx} }}')
            subprocess.run(['nginx','-t','-c',str(configuration)],capture_output=True,check=True,timeout=20)
            process=subprocess.Popen(['nginx','-c',str(configuration)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            deadline=time.monotonic()+30
            while True:
                if process.poll() is not None:raise RuntimeError('Isolated nginx exited')
                try:
                    with socket.create_connection(('127.0.0.1',front),timeout=1):break
                except OSError:
                    if time.monotonic()>=deadline:raise RuntimeError('Isolated nginx readiness timed out')
                    time.sleep(.1)
            for index in range(5):assert request(front,'invalid',f'198.51.100.{index+1}')==401
            assert request(front,password,'198.51.100.99')==429,'Forged header bypassed the public proxy limit'
            assert request(direct,password,'198.51.100.99')==200,'Independent client was blocked'
            for _ in range(5):assert request(direct,'invalid','198.51.100.100')==401
            assert request(direct,password,'198.51.100.100')==429
            assert request(direct,password,'198.51.100.101')==200
            result={'result':'PASS','realNginxTemplateUsed':True,'forgedProxyHeaderRejected':True,'independentClientsAllowed':True,'repeatedAttemptsBlocked':True,'productionCredentialsRead':False,'productionServicesChanged':False,'controlPlaneSha256':hashlib.sha256(data['controlPlaneSource'].encode()).hexdigest(),'provisionSha256':hashlib.sha256(data['provisionSource'].encode()).hexdigest(),'scope':'Candidate modules with disposable auth state and independent loopback nginx; deployed production login is a separate check'}
        finally:
            if process:
                process.terminate()
                try:process.wait(timeout=10)
                except subprocess.TimeoutExpired:process.kill();process.wait(timeout=10)
            server.shutdown();server.server_close();thread.join(timeout=5)
    result['temporaryResourcesRemoved']=True
    print(json.dumps(result))

if __name__=='__main__':main()
