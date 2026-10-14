"""Real instance firewall rules only in a newly created disposable net namespace."""
import hashlib,importlib.util,json,pathlib,secrets,subprocess,sys,tempfile

sources=json.load(sys.stdin);source=sources['source']
namespace='sorna-fw-'+secrets.token_hex(5)
created=False
try:
    result=subprocess.run(['ip','netns','add',namespace],capture_output=True,timeout=15)
    if result.returncode:raise RuntimeError('Cannot create isolated firewall namespace; no firewall test executed')
    created=True
    with tempfile.TemporaryDirectory(prefix='sorna-instance-firewall-') as directory:
        root=pathlib.Path(directory);file=root/'candidate.py';file.write_text(source)
        spec=importlib.util.spec_from_file_location('candidate',file);p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);p.ROOT=root/'tunnel'
        p.execute=lambda args:subprocess.run(['ip','netns','exec',namespace,*args],capture_output=True,timeout=30).returncode
        for family in [4,6]:
            rule={'family':family,'protocol':'udp','port':51820,'source':''}
            for identifier in [None,'first','second']:p.apply([rule],identifier)
            assert all(p.exists(rule,identifier) for identifier in [None,'first','second'])
            p.apply([],'first')
            assert not p.exists(rule,'first') and p.exists(rule,'second') and p.exists(rule)
            saved=subprocess.run(['ip','netns','exec',namespace,'iptables-save' if family==4 else 'ip6tables-save'],capture_output=True,text=True,check=True,timeout=30).stdout
            assert 'sorna-tunnel:first' not in saved and 'sorna-tunnel:second' in saved
            p.apply([],'second');p.apply([])
            assert not any(p.exists(rule,identifier) for identifier in [None,'first','second'])
        lock_root=p.scope('first')[0]
        code="""import importlib.util,pathlib,sys
spec=importlib.util.spec_from_file_location('candidate',sys.argv[1]);p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
try:
 with p.firewall_lock(pathlib.Path(sys.argv[2]),timeout=.2):pass
except ValueError:sys.exit(7)
"""
        def lock_child(target):
            return subprocess.run([sys.executable,'-c',code,str(file),str(target)],capture_output=True,timeout=10).returncode
        with p.firewall_lock(lock_root):
            assert lock_child(lock_root)==7,'Same instance lock was bypassed'
            assert lock_child(p.scope('second')[0])==0,'Independent instance was blocked'
        assert lock_child(lock_root)==0,'Instance lock was not released'
        # Exercise the separate worker's real files, OpenSSL and namespace
        # firewall; systemctl is deliberately intercepted, never deployed.
        for name in ['tunnel_config','tunnel_binary','tunnel_pki']:
            dependency=root/(name+'.py');dependency.write_text(sources[name])
            spec=importlib.util.spec_from_file_location(name,dependency)
            module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);sys.modules[name]=module
        sys.modules['tunnel_firewall']=p
        credentials=sys.modules['tunnel_pki'].generate_credentials()
        worker_file=root/'worker.py';worker_file.write_text(sources['workerSource'])
        spec=importlib.util.spec_from_file_location('worker_parent',worker_file)
        parent_worker=importlib.util.module_from_spec(spec);spec.loader.exec_module(parent_worker)
        parent_worker.ROOT=p.ROOT;parent_worker.UNIT=root/'sorna-tunnel.service'
        units=[]
        for identifier,mode,relay in [('first','standard',24443),('second','reverse',24444)]:
            worker=parent_worker.instance_worker(identifier)
            actual_command=worker.command
            def execute_command(args):
                if args[0]=='openssl':return actual_command(args)
                assert args[0]=='systemctl','Unexpected candidate command'
                return ''
            worker.command=execute_command;worker.install=lambda:None
            stage=worker.stage({'mode':mode,'side':'entry','entryHost':'192.0.2.1','exitHost':'192.0.2.2','relayPort':relay,'ports':{'wireguard':51820},'credentials':credentials['client' if mode=='standard' else 'server']})
            worker.activate(stage['generation'])
            assert worker.inspect_generation(stage['generation'])['success']
            unit=worker.UNIT.read_text()
            assert str(worker.ROOT)+'/current/gost.json' in unit and 'tunnel_firewall.py '+identifier+'\n' in unit
            assert (worker.ROOT.stat().st_mode&0o777)==0o700
            assert (worker.ROOT.parent.stat().st_mode&0o777)==0o700
            units.append(worker.UNIT)
        assert units[0]!=units[1] and not (root/'sorna-tunnel.service').exists()
        assert not parent_worker.CONFIGURED and parent_worker.ROOT==p.ROOT
        for identifier in ['first','second']:p.apply([],identifier)
finally:
    if created:subprocess.run(['ip','netns','delete',namespace],capture_output=True,timeout=15,check=True)
print(json.dumps({'result':'PASS','realIpv4Firewall':True,'realIpv6Firewall':True,'crossProcessInstanceLocks':True,'independentInstanceOwnership':True,'legacyRulesPreserved':True,'realWorkerCertificateValidation':True,'separateWorkerFilesAndUnits':True,'temporaryNamespaceRemoved':True,'scope':'Isolated network namespace, private instance locks, worker files and OpenSSL; systemctl intercepted, service deployment and traffic excluded','sourceSha256':hashlib.sha256(source.encode()).hexdigest(),'workerSha256':hashlib.sha256(sources['workerSource'].encode()).hexdigest()}))
