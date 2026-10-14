"""Real standard/reverse systemd services only inside the disposable Ubuntu VM."""
import contextlib,hashlib,importlib.util,json,pathlib,secrets,shutil,socket,subprocess,sys,tempfile,threading,time,os,re

request=json.load(sys.stdin)
if set(request)!={'sources','attemptId'} or not re.fullmatch(r'[a-f0-9]{10}',request['attemptId']):raise ValueError('Invalid test attempt identity')
sources=request['sources']
state=pathlib.Path('/etc/sorna')
settings=json.loads((state/'settings.json').read_text())
if settings.get('host')!='10.0.2.15' or 'DataSourceNoCloud' not in pathlib.Path('/var/lib/cloud/instance/datasource').read_text():raise ValueError('Isolated Ubuntu guest required')
units=['nginx','sorna-agent','sorna-xray','sorna-hysteria','wg-quick@sorna0','sorna-sshd','sorna-sshd-tls','sorna-stunnel']
def healthy():
    return {unit:subprocess.run(['systemctl','is-active','--quiet',unit],timeout=15).returncode==0 for unit in units}
before_health=healthy()
if not all(before_health.values()):raise ValueError('Existing VPN services must be healthy before testing')
before={name:hashlib.sha256((state/name).read_bytes()).hexdigest() for name in ['settings.json','clients.json','xray.json']}
prefix='validation-'+request['attemptId']
workers=[];generations={};cleanup_errors=[];echo_sockets=[];threads=[];stop=threading.Event();binary_created=False;binary_hash=None
report={'result':'RUNNING','sourceHashes':{name:hashlib.sha256(source.encode()).hexdigest() for name,source in sources.items()},'scope':'Actual systemd GOST standard/reverse services and TCP/UDP echo in one disposable Ubuntu guest; public reachability and two-host topology excluded'}
report_root=state/'validation-tunnel-reports'
if report_root.is_symlink():raise ValueError('Unsafe test report directory')
report_root.mkdir(mode=0o700,exist_ok=True);report_root.chmod(0o700)
report_file=report_root/(request['attemptId']+'.json')
if report_file.exists() or report_file.is_symlink():raise ValueError('Refusing to reuse a test attempt')
def checkpoint(phase):
    report['phase']=phase;report['testInstances']=[worker.INSTANCE for worker in workers]
    temporary=report_root/(request['attemptId']+'-'+secrets.token_hex(6)+'.tmp')
    descriptor=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(descriptor,'w') as handle:
        json.dump(report,handle);handle.flush();os.fsync(handle.fileno())
    os.replace(temporary,report_file)
checkpoint('preparing')

def digest_file(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def echo_tcp(listener):
    while not stop.is_set():
        try:
            connection,_=listener.accept()
            with connection:
                connection.settimeout(2);data=connection.recv(1024)
                if data:connection.sendall(data)
        except (OSError,socket.timeout):pass
def echo_udp(listener):
    while not stop.is_set():
        try:
            data,address=listener.recvfrom(1024);listener.sendto(data,address)
        except (OSError,socket.timeout):pass
def free_port(transport):
    with socket.socket(type=transport) as listener:
        listener.bind(('127.0.0.1',0));return listener.getsockname()[1]
def traffic(ports):
    payload=secrets.token_bytes(32)
    with socket.create_connection(('127.0.0.1',ports['ssh-direct']),timeout=20) as connection:
        connection.sendall(payload)
        if connection.recv(1024)!=payload:raise ValueError('TCP tunnel echo did not match')
    with socket.socket(type=socket.SOCK_DGRAM) as listener:
        listener.settimeout(20);listener.sendto(payload,('127.0.0.1',ports['wireguard']))
        if listener.recvfrom(1024)[0]!=payload:raise ValueError('UDP tunnel echo did not match')
def wait_pair(pair):
    deadline=time.monotonic()+90
    while True:
        try:
            for worker in pair.values():
                if not worker.health()['success']:raise ValueError('Tunnel unhealthy')
            return
        except Exception:
            if time.monotonic()>=deadline:raise
            time.sleep(1)

with contextlib.nullcontext(tempfile.mkdtemp(prefix='validation-tunnel-runtime-',dir=str(state))) as directory:
    root=pathlib.Path(directory);root.chmod(0o700);sys.path.insert(0,str(root))
    try:
        for name,source in sources.items():
            if name not in ['tunnel_deploy','tunnel_firewall','tunnel_config','tunnel_binary','tunnel_pki']:raise ValueError('Invalid runtime module')
            file=root/(name+'.py');file.write_text(source);file.chmod(0o600)
        import tunnel_deploy as parent,tunnel_pki,tunnel_binary
        parent.FIREWALL_HELPER=root/'tunnel_firewall.py'
        # Verify the official pinned archive once; never replace an unrelated binary.
        import urllib.request
        architecture=tunnel_binary.platform.machine();name,expected=tunnel_binary.ARTIFACTS[architecture]
        url=f'https://github.com/go-gost/gost/releases/download/v{tunnel_binary.VERSION}/gost_{tunnel_binary.VERSION}_linux_{name}.tar.gz'
        with urllib.request.urlopen(url,timeout=90) as response:archive=response.read(100*1024*1024+1)
        binary=tunnel_binary.verified_binary(archive,expected);binary_hash=hashlib.sha256(binary).hexdigest()
        executable=pathlib.Path('/usr/local/bin/sorna-gost')
        if executable.exists():
            if executable.is_symlink() or digest_file(executable)!=binary_hash:raise ValueError('Existing unrelated GOST binary was not replaced')
        else:
            with executable.open('xb') as handle:handle.write(binary)
            executable.chmod(0o755);binary_created=True
        credentials=tunnel_pki.generate_credentials()
        targets={}
        for tag,transport,target in [('ssh-direct',socket.SOCK_STREAM,echo_tcp),('wireguard',socket.SOCK_DGRAM,echo_udp)]:
            listener=socket.socket(type=transport);listener.bind(('127.0.0.1',0));listener.settimeout(.5)
            if transport==socket.SOCK_STREAM:listener.listen()
            targets[tag]=listener.getsockname()[1];echo_sockets.append(listener)
            thread=threading.Thread(target=target,args=(listener,),daemon=True);thread.start();threads.append(thread)
        pairs={};ports={}
        for mode in ['standard','reverse']:
            pairs[mode]={};ports[mode]={'ssh-direct':free_port(socket.SOCK_STREAM),'wireguard':free_port(socket.SOCK_DGRAM)}
            for side in ['entry','exit']:
                worker=parent.instance_worker(prefix+'-'+mode+'-'+side)
                if worker.ROOT.exists() or worker.UNIT.exists():raise ValueError('Refusing to reuse an existing test instance')
                worker.install=lambda:None;workers.append(worker);pairs[mode][side]=worker
        checkpoint('instances-allocated')
        for mode,pair in pairs.items():
            relay=free_port(socket.SOCK_STREAM)
            for side,worker in pair.items():
                role='server' if side==('exit' if mode=='standard' else 'entry') else 'client'
                payload={'generation':'generation-'+secrets.token_hex(12),'mode':mode,'side':side,'entryHost':'127.0.0.1','exitHost':'127.0.0.1','relayPort':relay,'ports':ports[mode],'targetPorts':targets,'credentials':credentials[role]}
                staged=worker.stage(payload)
                generations[worker.INSTANCE]=staged['generation']
                receipt=worker.ROOT/staged['generation']/'stage-request.json'
                before_receipt=receipt.read_bytes()
                if worker.stage(payload)!=staged or receipt.read_bytes()!=before_receipt:raise ValueError('Repeated stage changed the owned generation')
                report.setdefault('repeatableStageInstances',[]).append(worker.INSTANCE)
            order=['exit','entry'] if mode=='standard' else ['entry','exit']
            for side in order:pair[side].activate(generations[pair[side].INSTANCE])
            wait_pair(pair);traffic(ports[mode])
            for worker in pair.values():
                generation=generations[worker.INSTANCE];snapshot=worker.ROOT/generation/'activation.json'
                original_snapshot=snapshot.read_bytes()
                repeated=worker.activate(generation)
                if repeated.get('success') is not True or snapshot.read_bytes()!=original_snapshot:raise ValueError('Repeated activation changed the recovery snapshot')
                report.setdefault('repeatableActivationInstances',[]).append(worker.INSTANCE)
            checkpoint(mode+'-traffic-verified')
        report['bothModesTcpUdp']=True
        checkpoint('both-modes-verified')
        first=pairs['standard']
        for side in ['entry','exit']:first[side].remove_generation(generations[first[side].INSTANCE])
        wait_pair(pairs['reverse']);traffic(ports['reverse']);report['removingOnePreservesOther']=True
        checkpoint('independent-removal-verified')
        for side in ['exit','entry']:first[side].restore_removed(generations[first[side].INSTANCE])
        wait_pair(first);traffic(ports['standard']);traffic(ports['reverse']);report['restoreAndOtherTunnelTraffic']=True
        checkpoint('restore-verified')
        report['sourceHashes']={name:hashlib.sha256(source.encode()).hexdigest() for name,source in sources.items()}
        report['trafficChecksPassed']=True
    except Exception as error:
        report.update(result='FAIL',error=str(error))
        report['serviceDiagnostics']={worker.INSTANCE:{
            'status':subprocess.run(['systemctl','show',worker.SERVICE,'--property=ActiveState,SubState,Result,ExecMainStatus'],capture_output=True,text=True,timeout=15).stdout,
            'journal':subprocess.run(['journalctl','-u',worker.SERVICE,'--no-pager','-n','15','-o','cat'],capture_output=True,text=True,timeout=15).stdout
        } for worker in workers}
    finally:
        try:checkpoint('cleaning-up')
        except Exception as error:report.update(result='FAIL',checkpointError=str(error))
        for worker in reversed(workers):
            try:
                generation=generations.get(worker.INSTANCE)
                current=worker.ROOT/'current'
                if worker.UNIT.exists() or current.is_symlink():
                    if not generation:raise ValueError('Unowned test unit requires inspection')
                    worker.remove_generation(generation)
                if worker.ROOT.exists():
                    if worker.ROOT.is_symlink() or worker.ROOT.parent.resolve()!=pathlib.Path('/etc/sorna/tunnels').resolve() or not worker.ROOT.name.startswith(prefix+'-'):raise ValueError('Unsafe test cleanup path')
                    shutil.rmtree(worker.ROOT)
            except Exception as error:cleanup_errors.append({'instance':worker.INSTANCE,'error':str(error)})
        stop.set()
        for listener in echo_sockets:listener.close()
        for thread in threads:thread.join(timeout=3)
        if binary_created and not cleanup_errors:
            executable=pathlib.Path('/usr/local/bin/sorna-gost')
            if executable.is_file() and not executable.is_symlink() and digest_file(executable)==binary_hash:executable.unlink()
            else:cleanup_errors.append({'error':'Test binary changed; cleanup refused'})
        after={name:digest_file(state/name) for name in before}
        report['vpnStatePreserved']=before==after;report['existingServicesHealthy']=all(healthy().values())
        report['temporaryServicesRemoved']=not cleanup_errors
        report['testInstances']=[worker.INSTANCE for worker in workers]
        if cleanup_errors or not report['vpnStatePreserved'] or not report['existingServicesHealthy']:report.update(result='FAIL',cleanupErrors=cleanup_errors)
        if not cleanup_errors:
            if root.parent.resolve()!=state.resolve() or not root.name.startswith('validation-tunnel-runtime-'):raise ValueError('Unsafe runtime cleanup path')
            shutil.rmtree(root)
        else:report['retainedRuntimeForRecovery']=str(root)
        if report['result']=='RUNNING':report['result']='PASS' if report.get('trafficChecksPassed') else 'FAIL'
        try:checkpoint('completed')
        except Exception as error:report.update(result='FAIL',checkpointError=str(error))
print(json.dumps(report))
