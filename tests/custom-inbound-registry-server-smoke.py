"""Real create/delete RPC, owned firewall and traffic in a disposable guest."""
import base64,hashlib,json,os,pathlib,secrets,socket,subprocess,sys,time,types
from urllib.parse import urlsplit,parse_qs

data=json.load(sys.stdin);source=data.get('candidateSource')
if not isinstance(source,str):raise ValueError('Explicit candidate source required')
sys.path.insert(0,'/usr/local/lib/sorna')
p=types.ModuleType('control_plane');p.__file__='/usr/local/lib/sorna/control_plane.py'
exec(compile(source,'candidate-control-plane','exec'),p.__dict__)
sys.modules['control_plane']=p

def free_port():
    with socket.socket() as handle:handle.bind(('127.0.0.1',0));return handle.getsockname()[1]

def write_module(target,text):
    temporary=target.with_suffix('.validation.tmp')
    try:
        with temporary.open('wb') as stream:
            os.chmod(temporary,0o644);stream.write(text.encode('utf-8'));stream.flush();os.fsync(stream.fileno())
        temporary.replace(target)
        descriptor=os.open(str(target.parent),os.O_RDONLY)
        try:os.fsync(descriptor)
        finally:os.close(descriptor)
    finally:temporary.unlink(missing_ok=True)

def rule_present(tag,port):
    result=subprocess.run(['iptables','-w','10','-C','INPUT','-p','tcp','--dport',str(port),'-m','comment','--comment','sorna-xray:'+tag,'-j','ACCEPT'],capture_output=True,timeout=15)
    if result.returncode not in [0,1]:raise ValueError('Owned firewall rule observation failed')
    return result.returncode==0

def rejected_creation_preserves_state(item,inject_restart=False):
    before={name:p.load(name) for name in ['settings.json','xray.json','disabled-inbounds.json']}
    firewall=p.FIREWALL_SCRIPT.read_bytes();original=p.command;injected=False
    def command(args,*rest,**kwargs):
        nonlocal injected
        if inject_restart and not injected and args==['systemctl','restart','sorna-xray']:
            injected=True;raise ValueError('Injected custom listener restart failure')
        return original(args,*rest,**kwargs)
    p.command=command
    try:
        try:p.rpc('applyCustomXrayInbounds',[{'create':[item],'delete':[]},p.xray_inbound_revision()])
        except ValueError as failure:
            if inject_restart:
                if not injected or 'Injected custom listener restart failure' not in str(failure):raise
            elif not str(failure).startswith('/usr/local/bin/xray returned '):raise
        else:raise ValueError('Expected custom listener rejection did not occur')
    finally:p.command=original
    if any(p.load(name)!=value for name,value in before.items()) or p.FIREWALL_SCRIPT.read_bytes()!=firewall or p.load('xray-inbound-change.json',{}):raise ValueError('Rejected custom listener did not preserve original state')
    if rule_present(item['config']['tag'],item['config']['port']):raise ValueError('Rejected custom listener left a firewall rule')
    p.command(['systemctl','is-active','--quiet','sorna-xray'])

def main():
    original_settings=p.load('settings.json',{});original_cfg=p.load('xray.json',{})
    if original_settings.get('host')!='10.0.2.15' or p.load('clients.json',[]) or p.load('client-creations.json',{}) or p.load('xray-inbound-change.json',{}) or original_settings.get('customXrayInbounds'):raise ValueError('Empty isolated validation guest required')
    journal='custom-registry-smoke.json'
    if (p.ROOT/journal).exists():raise ValueError('Inspect the previous fixture before retrying')
    tag='ssh-registry-smoke';operation=secrets.token_hex(16);identifier=None;core=None;mutated=False;agent_stopped=False
    original_firewall=p.FIREWALL_SCRIPT.read_text()
    module_path=pathlib.Path(p.__file__)
    if module_path.is_symlink():raise ValueError('Unexpected installed module path')
    original_module=module_path.read_bytes().decode('utf-8')
    settings=json.loads(json.dumps(original_settings));cfg=json.loads(json.dumps(original_cfg))
    template=next(row for row in cfg['inbounds'] if row['tag']=='vless-reality')
    listener=json.loads(json.dumps(template));listener.update(tag=tag,listen='127.0.0.1',port=free_port());listener['settings']['clients']=[]
    vmess=bool(data.get('testVmess'))
    transport=data.get('vmessTransport','tcp')
    if transport not in ['tcp','ws','grpc']:raise ValueError('Unsupported validation transport')
    if vmess:
        stream={'network':transport,'security':'none'}
        if transport=='ws':stream['wsSettings']={'path':'/sorna-validation','headers':{'Host':'sorna-validation.example'}}
        if transport=='grpc':stream['grpcSettings']={'serviceName':'sorna-validation','multiMode':False}
        listener.update(protocol='vmess',settings={'clients':[]},streamSettings=stream)
    listeners=[listener]
    for index in range(1,8):
        extra=json.loads(json.dumps(listener));extra['tag']=tag+'-'+str(index)
        extra['port']=free_port()
        while extra['port'] in {row['port'] for row in listeners}:extra['port']=free_port()
        listeners.append(extra)
    fixture_tags=[row['tag'] for row in listeners]
    if any(row.get('tag')==tag for row in cfg['inbounds']+p.load('disabled-inbounds.json',[])):raise ValueError('Fixture tag already exists')
    try:
        p.command(['systemctl','is-active','--quiet','sorna-agent'])
        with p.locked_state():
            p.save(journal,{'operation':operation,'oldSettings':original_settings,'oldConfig':original_cfg,'oldFirewall':original_firewall,'oldModule':original_module,'fixtureTag':tag,'fixtureTags':fixture_tags,'agentWasActive':True})
        # The installed guest agent predates this candidate's journal schema.
        # Stop it during this isolated test; restart only after complete cleanup.
        p.command(['systemctl','stop','sorna-agent']);agent_stopped=True;mutated=True
        write_module(module_path,source)
        invalid=json.loads(json.dumps(template));invalid.update(tag='custom-invalid-core',listen='127.0.0.1',port=free_port());invalid['settings']['clients']=[];invalid['streamSettings']['realitySettings']['privateKey']='invalid-key'
        rejected_creation_preserves_state({'config':invalid,'remark':'Invalid candidate test','enable':True})
        rollback=json.loads(json.dumps(listener));rollback.update(tag='custom-rollback-smoke',port=free_port())
        rejected_creation_preserves_state({'config':rollback,'remark':'Rollback candidate test','enable':True},True)
        p.rpc('applyCustomXrayInbounds',[{'create':[{'config':row,'remark':'Temporary custom registry test','enable':True} for row in listeners],'delete':[]},p.xray_inbound_revision()])
        settings=p.load('settings.json',{})
        if not p.FIREWALL_SCRIPT.read_text().endswith(p.CUSTOM_FIREWALL_HOOK):raise ValueError('Custom listener firewall hook is not persistent')
        if not rule_present(tag,listener['port']):raise ValueError('Create RPC did not install its owned firewall rule')
        p.command([str(p.FIREWALL_SCRIPT)])
        if not rule_present(tag,listener['port']):raise ValueError('Persistent firewall hook did not retain its owned rule')
        account=p.rpc('createClient',[{'name':'Temporary custom registry test','protocols':fixture_tags,'webCreationOperation':operation}]);identifier=account['id']
        if {row['tag'] for row in account['inboundLinks']}!=set(fixture_tags):raise ValueError('Eight-listener account exports are incomplete')
        p.rpc('updateClient',[identifier,{'protocols':fixture_tags[:-1]}])
        p.rpc('updateClient',[identifier,{'protocols':fixture_tags}])
        persisted=next(row for row in p.load('clients.json',[]) if row['id']==identifier)
        if set(persisted['protocolIds'])!=set(fixture_tags):raise ValueError('Eight-listener account edit did not persist')
        if account.get('sshUsername'):raise ValueError('Custom Xray tag incorrectly created an SSH account')
        link=next(row for row in account['inboundLinks'] if row['tag']==tag)
        uri=urlsplit(link['uri']);query={key:value[0] for key,value in parse_qs(uri.query).items()}
        if vmess:
            vmess_profile=json.loads(base64.b64decode(link['uri'][8:],validate=True))
            if int(vmess_profile['port'])!=listener['port'] or vmess_profile['id']!=account['uuid'] or vmess_profile['aid']!='0':raise ValueError('VMess export is inconsistent')
        elif uri.port!=listener['port'] or query.get('flow')!='xtls-rprx-vision':raise ValueError('Custom listener export is inconsistent')
        protocol=next(row for row in p.rpc('getProtocols',[]) if row['id']==tag)
        if protocol['category']!='xray':raise ValueError('Custom listener inventory category is incorrect')
        port=free_port()
        if vmess:
            outbound={'protocol':'vmess','settings':{'vnext':[{'address':'127.0.0.1','port':int(vmess_profile['port']),'users':[{'id':vmess_profile['id'],'security':vmess_profile['scy']}]}]},'streamSettings':{'network':vmess_profile['net'],'security':'none'}}
            if vmess_profile['net']=='ws':outbound['streamSettings']['wsSettings']={'path':vmess_profile['path'],'headers':{'Host':vmess_profile['host']}}
            if vmess_profile['net']=='grpc':outbound['streamSettings']['grpcSettings']={'serviceName':vmess_profile['path'],'multiMode':vmess_profile['type']=='multi'}
        else:
            outbound={'protocol':'vless','settings':{'vnext':[{'address':'127.0.0.1','port':uri.port,'users':[{'id':uri.username,'encryption':'none','flow':query['flow']}]}]},'streamSettings':{'network':'tcp','security':'reality','realitySettings':{'serverName':query['sni'],'fingerprint':query['fp'],'publicKey':query['pbk'],'shortId':query['sid']}}}
        client={'log':{'loglevel':'error'},'inbounds':[{'listen':'127.0.0.1','port':port,'protocol':'socks','settings':{'auth':'noauth','udp':False}}],'outbounds':[outbound]}
        core=subprocess.Popen(['/usr/local/bin/xray','run','-config','stdin:'],stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,text=True)
        core.stdin.write(json.dumps(client));core.stdin.close();deadline=time.monotonic()+90
        while True:
            if core.poll() is not None:raise ValueError('Custom listener client exited before readiness')
            try:
                with socket.create_connection(('127.0.0.1',port),timeout=1):break
            except OSError:
                if time.monotonic()>deadline:raise ValueError('Custom listener client readiness timed out')
                time.sleep(.5)
        response=subprocess.run(['curl','--silent','--show-error','--fail','--max-time','60','--socks5-hostname','127.0.0.1:'+str(port),'http://example.com/'],capture_output=True,text=True,timeout=90)
        if response.returncode or 'Example Domain' not in response.stdout:raise ValueError('External HTTP through custom listener failed')
        with p.locked_state():p.collect_client_usage(p.load('clients.json',[]))
        usage=p.load('client-usage.json',{}).get(identifier,{})
        if not usage.get('available') or usage.get('totalBytes',0)<=0:raise ValueError('Custom listener real traffic accounting is unavailable')
        measured=usage['totalBytes']
    finally:
        if core:
            core.terminate()
            try:core.wait(timeout=15)
            except subprocess.TimeoutExpired:core.kill();core.wait(timeout=15)
        if mutated:
            # Only this operation's account/intent may be reconciled.
            clients=p.load('clients.json',[]);pending=p.load('client-creations.json',{})
            if any(row.get('webCreationOperation')!=operation for row in clients) or any(record.get('client',{}).get('webCreationOperation')!=operation for record in pending.values()):raise ValueError('Unexpected account prevents fixture cleanup')
            p.recover_standalone_creations()
            for account in p.load('clients.json',[]):p.rpc('deleteClient',[account['id']])
            with p.locked_state():p.recover_xray_inbound_change()
            remaining=[value for value in fixture_tags if value in p.load('settings.json',{}).get('customXrayInbounds',{})]
            if remaining:
                p.rpc('applyCustomXrayInbounds',[{'create':[],'delete':remaining},p.xray_inbound_revision()])
            with p.locked_state():
                restored=p.load('settings.json',{})
                for key,default in [('customXrayInbounds',{}),('disabledProtocolIds',[])]:
                    if key not in original_settings and restored.get(key)==default:restored.pop(key,None)
                if restored!=original_settings:raise ValueError('Newer settings prevent fixture restoration')
                if p.load('xray.json',{})!=original_cfg or p.FIREWALL_SCRIPT.read_text()!=original_firewall:raise ValueError('Custom listener removal did not restore configuration and firewall')
                p.save('settings.json',original_settings)
                p.command(['systemctl','is-active','--quiet','sorna-xray'])
            if p.load('clients.json',[]) or p.load('client-creations.json',{}):raise ValueError('Fixture account cleanup incomplete')
            if any(rule_present(row['tag'],row['port']) for row in listeners):raise ValueError('Delete RPC did not remove its owned firewall rule')
            if module_path.read_bytes().decode('utf-8') not in [source,original_module]:raise ValueError('Newer installed module prevents restoration')
            write_module(module_path,original_module)
            if module_path.read_bytes()!=original_module.encode('utf-8'):raise ValueError('Installed module byte restoration failed')
            if agent_stopped:p.command(['systemctl','start','sorna-agent']);p.command(['systemctl','is-active','--quiet','sorna-agent'])
            with p.locked_state():(p.ROOT/journal).unlink()
    print(json.dumps({'result':'PASS','sourceSha256':hashlib.sha256(source.encode()).hexdigest(),'customTag':tag,'coreProtocol':'vmess' if vmess else 'vless','transport':transport if vmess else 'tcp','accountListenerCount':len(fixture_tags),'accountProtocolEditVerified':True,'createDeleteRpc':True,'realCoreRejectionPreservedState':True,'runtimeFailureRollbackPreservedState':True,'ownedFirewallAndBootHook':True,'firewallHookExecuted':True,'candidateModuleRestored':True,'clientEndpointOverriddenToLoopback':True,'externalHttp':True,'realUsageBytes':measured,'customAccountingAvailable':True,'sshAccountNotCreated':True,'originalConfigurationRestored':True,'temporaryAccountRemoved':True,'scope':'Candidate create/delete RPC on disposable Ubuntu guest with loopback listener and real owned firewall rules; public ingress, reboot and rendered form clicks excluded'}))

if __name__=='__main__':main()
