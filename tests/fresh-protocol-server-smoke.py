"""Real traffic using only a newly created account on the completed validation VM."""
import contextlib,hashlib,io,json,os,pathlib,secrets,socket,subprocess,sys,tempfile,time,types
from urllib.parse import urlsplit,parse_qs
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p

def run(args,**kwargs):
    result=subprocess.run(args,capture_output=True,text=True,timeout=120,**kwargs)
    if result.returncode:raise RuntimeError(args[0]+' failed during protocol validation')
    return result.stdout

def free_port():
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0));return listener.getsockname()[1]

def ready(process,port):
    deadline=time.monotonic()+90
    while time.monotonic()<deadline:
        if process.poll() is not None:raise RuntimeError('Protocol client exited before readiness')
        try:
            with socket.create_connection(('127.0.0.1',port),timeout=1):return
        except OSError:time.sleep(.5)
    raise RuntimeError('Protocol client readiness deadline exceeded')

def external_http(port):
    body=run(['curl','--silent','--show-error','--fail','--max-time','60','--socks5-hostname','127.0.0.1:'+str(port),'http://example.com/'])
    if 'Example Domain' not in body:raise RuntimeError('External HTTP response did not match')

def stop(process):
    if process:
        process.terminate()
        try:process.wait(timeout=10)
        except subprocess.TimeoutExpired:process.kill();process.wait(timeout=10)

def main():
    global p
    data=json.load(sys.stdin)
    candidate=data.get('candidateSource')
    if candidate is not None:
        if not isinstance(candidate,str) or len(candidate.encode())>2097152:raise ValueError('Invalid candidate source')
        # Exercise candidate code against the disposable guest without replacing
        # its installed service files. Both versions use the same state lock.
        module=types.ModuleType('control_plane');module.__file__='/usr/local/lib/sorna/control_plane.py'
        exec(compile(candidate,'candidate-control-plane','exec'),module.__dict__)
        p=module;sys.modules['control_plane']=module
    source=candidate.encode() if candidate is not None else pathlib.Path(p.__file__).read_bytes()
    settings=p.load('settings.json',{})
    expected={'vless-reality','wireguard','ssh-direct'}
    if data.get('includeAdditional'):expected.update({'vless-ws-tls','trojan-tls','ssh-tls','shadowsocks-2022','hysteria2'})
    if settings.get('host')!='10.0.2.15' or set(settings.get('selectedProtocolIds',[]))!=expected:raise ValueError('Explicit isolated validation guest required')
    if p.load('installation.json',{}).get('state')!='completed':raise ValueError('Complete the existing installation first')
    # Management SSH can become available before VPN units finish booting.
    deadline=time.monotonic()+180
    while True:
        states=[subprocess.run(['systemctl','is-active',unit],capture_output=True,text=True).stdout.strip() for unit in ['sorna-state-recovery','sorna-xray','wg-quick@sorna0','sorna-agent','sorna-sshd']]
        if all(state=='active' for state in states):break
        if time.monotonic()>=deadline:raise ValueError('VPN services did not finish booting; no test account created')
        time.sleep(2)
    if p.load('client-creations.json',{}):raise ValueError('Inspect pending account operations before testing')
    before={row['id'] for row in p.load('clients.json',[])};identifier=None;process=None;checks={}
    try:
        account=p.rpc('createClient',[{'name':'Temporary fresh VM protocol test','protocols':['vless-reality','wireguard','ssh-direct'],'webCreationOperation':secrets.token_hex(16)}])
        if account['id'] in before:raise ValueError('Refusing to mutate an existing account')
        identifier=account['id']
        uri=urlsplit(next(row['uri'] for row in account['inboundLinks'] if row['tag']=='vless-reality'));query={key:value[0] for key,value in parse_qs(uri.query).items()}
        port=free_port()
        config={'log':{'loglevel':'error'},'inbounds':[{'listen':'127.0.0.1','port':port,'protocol':'socks','settings':{'auth':'noauth','udp':False}}],'outbounds':[{'protocol':'vless','settings':{'vnext':[{'address':uri.hostname,'port':uri.port,'users':[{'id':uri.username,'encryption':'none','flow':query.get('flow','')}]}]},'streamSettings':{'network':'tcp','security':'reality','realitySettings':{'serverName':query['sni'],'fingerprint':query.get('fp','chrome'),'publicKey':query['pbk'],'shortId':query.get('sid','')}}}]}
        process=subprocess.Popen(['/usr/local/bin/xray','run','-config','stdin:'],stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,text=True)
        process.stdin.write(json.dumps(config));process.stdin.close();ready(process,port);external_http(port);stop(process);process=None
        checks['vlessReality']={'result':'PASS','exportUsed':True,'externalHttp':True}
        # /run is mounted noexec on fresh Ubuntu cloud images. The private
        # askpass helper must live on an executable filesystem and is removed
        # with its temporary directory; credentials stay in process memory.
        with tempfile.TemporaryDirectory(prefix='sorna-ssh-smoke-',dir='/root') as folder:
            root=pathlib.Path(folder);known=root/'known_hosts';host=(pathlib.Path('/etc/ssh/ssh_host_ed25519_key.pub').read_text().split())[:2]
            known.write_text('[127.0.0.1]:'+str(account['sshPort'])+' '+' '.join(host)+'\n');known.chmod(0o600)
            askpass=root/'askpass';askpass.write_text('#!/usr/bin/python3\nimport os\nprint(os.environ["SORNA_SMOKE_SSH_PASSWORD"])\n');askpass.chmod(0o700)
            port=free_port();env={**os.environ,'SSH_ASKPASS':str(askpass),'SSH_ASKPASS_REQUIRE':'force','DISPLAY':':sorna-validation','SORNA_SMOKE_SSH_PASSWORD':account['sshPassword']}
            process=subprocess.Popen(['ssh','-F','/dev/null','-N','-D','127.0.0.1:'+str(port),'-p',str(account['sshPort']),'-o','PreferredAuthentications=password','-o','PubkeyAuthentication=no','-o','NumberOfPasswordPrompts=1','-o','ExitOnForwardFailure=yes','-o','StrictHostKeyChecking=yes','-o','GlobalKnownHostsFile=/dev/null','-o','UserKnownHostsFile='+str(known),account['sshUsername']+'@127.0.0.1'],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,env=env)
            try:ready(process,port);external_http(port)
            except Exception as failure:
                probe=subprocess.run(['ssh','-F','/dev/null','-N','-p',str(account['sshPort']),'-o','ConnectTimeout=15','-o','PreferredAuthentications=password','-o','PubkeyAuthentication=no','-o','NumberOfPasswordPrompts=1','-o','StrictHostKeyChecking=yes','-o','GlobalKnownHostsFile=/dev/null','-o','UserKnownHostsFile='+str(known),account['sshUsername']+'@127.0.0.1'],stdin=subprocess.DEVNULL,capture_output=True,text=True,env=env,timeout=25)
                detail=probe.stderr.replace(account['sshPassword'],'[redacted]').replace(account['sshUsername'],'[test-user]')[-1200:]
                raise RuntimeError('Dedicated SSH validation failed: '+detail) from failure
            stop(process);process=None
        checks['ssh']={'result':'PASS','accountCredentialsUsed':True,'hostKeyPinned':True,'externalHttp':True}
        namespace={'__name__':'fresh_wireguard_smoke'}
        exec(compile(data['wireguardSource'],'wireguard-server-smoke.py','exec'),namespace)
        namespace['run']=run;old=sys.argv;output=io.StringIO()
        try:
            sys.argv=['wireguard-server-smoke.py',identifier]
            with contextlib.redirect_stdout(output):namespace['main']()
        finally:sys.argv=old
        checks['wireguard']=json.loads(output.getvalue())
    finally:
        stop(process)
        if identifier:p.rpc('deleteClient',[identifier])
        if {row['id'] for row in p.load('clients.json',[])}!=before:raise RuntimeError('Temporary account cleanup did not preserve prior accounts')
    print(json.dumps({'result':'PASS','checks':checks,'sourceSha256':hashlib.sha256(source).hexdigest(),'sourceMode':'candidate in isolated process' if candidate is not None else 'installed module','temporaryAccountRemoved':True,'priorAccountsPreserved':True,'scope':'Fresh Ubuntu VM protocol traffic using real exports; guest-local client endpoints, public inbound reachability excluded'}))

if __name__=='__main__':main()
