"""Temporary loopback Hysteria health check; no installed service changes."""
import base64,gzip,io,hashlib,http.client,json,pathlib,platform,secrets,socket,subprocess,sys,tempfile,time,types

data=json.load(sys.stdin)
provision=types.ModuleType('candidate_hysteria_provision');sys.modules[provision.__name__]=provision
exec(compile(data['provisionSource'],'candidate-provision','exec'),provision.__dict__)
root=pathlib.Path('/etc/sorna')
files=['settings.json','clients.json','xray.json']
before={name:hashlib.sha256((root/name).read_bytes()).hexdigest() for name in files}
settings=json.loads((root/'settings.json').read_text())
domain=settings['domain'];certificate=pathlib.Path('/etc/letsencrypt/live')/domain
assert (certificate/'fullchain.pem').is_file() and (certificate/'privkey.pem').is_file(),'Managed TLS certificate missing'
machine=platform.machine();arch={'x86_64':'amd64','aarch64':'arm64'}[machine]
if data.get('gzipBinary'):
    with gzip.GzipFile(fileobj=io.BytesIO(base64.b64decode(data['gzipBinary'],validate=True))) as stream:binary=stream.read(100*1024*1024+1)
    assert len(binary)<=100*1024*1024,'Oversized binary'
else:binary=provision.download(f'https://github.com/HyNetworks/hysteria/releases/download/{provision.HYSTERIA_VERSION}/hysteria-linux-{arch}')
assert hashlib.sha256(binary).hexdigest()==provision.HYSTERIA_SHA256[machine],'Hysteria checksum mismatch'
checks=[]
with tempfile.TemporaryDirectory(prefix='sorna-hysteria-health-') as tmp:
    folder=pathlib.Path(tmp);folder.chmod(0o700);executable=folder/'hysteria';executable.write_bytes(binary);executable.chmod(0o700)
    subprocess.run([str(executable),'version'],check=True,capture_output=True,timeout=10)
    for auth in [{'type':'command','command':'/usr/bin/false'},{'type':'userpass','userpass':{'cli-0123456789abcdef':secrets.token_urlsafe(32)}}]:
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as probe:
            probe.bind(('127.0.0.1',0));udp=probe.getsockname()[1]
        with socket.socket() as probe:
            probe.bind(('127.0.0.1',0));stats=probe.getsockname()[1]
        secret=secrets.token_urlsafe(32)
        config={'listen':f'127.0.0.1:{udp}','tls':{'cert':str(certificate/'fullchain.pem'),'key':str(certificate/'privkey.pem')},'auth':auth,'trafficStats':{'listen':f'127.0.0.1:{stats}','secret':secret}}
        file=folder/'config.json';file.write_text(json.dumps(config));file.chmod(0o600)
        with (folder/'log').open('w') as log:
            process=subprocess.Popen([str(executable),'server','--config',str(file)],stdout=log,stderr=log)
            try:
                deadline=time.monotonic()+15
                while True:
                    if process.poll() is not None:raise RuntimeError('Hysteria health process rejected '+auth['type']+' configuration')
                    conn=http.client.HTTPConnection('127.0.0.1',stats,timeout=1)
                    try:
                        conn.request('GET','/traffic',headers={'Authorization':secret});response=conn.getresponse()
                        assert response.status==200 and json.loads(response.read())=={},'Statistics read failed'
                        break
                    except OSError:
                        if time.monotonic()>=deadline:raise RuntimeError('Hysteria statistics listener did not start')
                        time.sleep(.1)
                    finally:conn.close()
                conn=http.client.HTTPConnection('127.0.0.1',stats,timeout=2)
                try:
                    conn.request('GET','/traffic');response=conn.getresponse();assert response.status in [401,403],'Statistics accepted unauthenticated request';response.read()
                finally:conn.close()
                sockets=subprocess.check_output(['ss','-H','-lun'],text=True)
                assert str(udp) in {line.split()[3].rsplit(':',1)[-1] for line in sockets.splitlines() if len(line.split())>3},'Hysteria UDP socket missing'
                checks.append(auth['type'])
            finally:
                if process.poll() is None:
                    process.terminate()
                    try:process.wait(timeout=5)
                    except subprocess.TimeoutExpired:process.kill();process.wait(timeout=5)
assert {name:hashlib.sha256((root/name).read_bytes()).hexdigest() for name in files}==before,'Installed files changed'
print(json.dumps({'result':'PASS','version':provision.HYSTERIA_VERSION,'checksumVerified':True,'authModes':checks,'udpListener':True,'statisticsAuthenticated':True,'temporaryProcessesRemoved':True,'installedFilesUnchanged':True,'scope':'Loopback service health and trusted certificate parsing; no remote client traffic'}))
