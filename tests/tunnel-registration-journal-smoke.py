"""Run installer registry programs with a real SIGKILL against private state."""
import hashlib,json,os,pathlib,signal,stat,subprocess,sys,tempfile

request=json.load(sys.stdin)
assert set(request)=={'controlPlane','registry','transaction'}
assert os.name=='posix', 'Real POSIX runtime required'
production=pathlib.Path('/etc/sorna')
names=['settings.json','clients.json','xray.json','inventory-tunnels.json']
def production_hashes():
    return {name:hashlib.sha256((production/name).read_bytes()).hexdigest() if (production/name).is_file() else None for name in names}
before=production_hashes()
source_hashes={key:hashlib.sha256(value.encode()).hexdigest() for key,value in request.items()}
with tempfile.TemporaryDirectory(prefix='sorna-registration-journal-',dir='/root') as directory:
    root=pathlib.Path(directory);root.chmod(0o700);state=root/'state';state.mkdir(mode=0o700)
    for name,source in request.items():
        target=root/(name+'.py');target.write_text(source);target.chmod(0o600)
    definition={'id':'bridge','managedInstanceId':'bridge','entryServerId':'entry','exitServerId':'exit','ports':{'wireguard':51821},'clientIngressHost':'192.0.2.1'}
    settings={'nodeId':'exit','selectedProtocolIds':['wireguard'],'ports':{'wireguard':51821},'clientIngressHost':'old.example','dns':{'preset':'system'}}
    def put(name,value):
        target=state/name;target.write_text(json.dumps(value));target.chmod(0o600)
    put('settings.json',settings);put('inventory-tunnels.json',[]);put('tunnel-hosts.json',{})
    bootstrap=root/'execute.py'
    bootstrap.write_text('''import importlib.util,json,os,pathlib,signal,sys
root=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location('control_plane',root/'controlPlane.py')
p=importlib.util.module_from_spec(spec);sys.modules['control_plane']=p;spec.loader.exec_module(p)
p.ROOT=root/'state'
if sys.argv[2]=='kill':
 original=p.save
 def interrupted(name,value):
  original(name,value)
  if name=='settings.json':os.kill(os.getpid(),signal.SIGKILL)
 p.save=interrupted
exec(compile((root/(sys.argv[1]+'.py')).read_text(),sys.argv[1],'exec'),{})
''');bootstrap.chmod(0o600)
    def execute(program,payload,kill=False,expected=0):
        result=subprocess.run([sys.executable,str(bootstrap),program,'kill' if kill else 'normal'],input=json.dumps(payload),capture_output=True,text=True,timeout=30)
        assert result.returncode==expected, 'Registry child did not return the expected status'
        return json.loads(result.stdout) if expected==0 else result
    read={'operation':'read','definition':definition}
    snapshot=execute('registry',read)
    payload={'operation':'write','definition':definition,'previous':None,'previousHosts':{},'hosts':{'entry':'192.0.2.1','exit':'192.0.2.2'},'previousIngress':snapshot['previousIngress']}
    execute('registry',payload,kill=True,expected=-signal.SIGKILL)
    journal=state/'tunnel-registration-files.json'
    assert journal.is_file() and stat.S_IMODE(journal.stat().st_mode)==0o600
    assert json.loads((state/'settings.json').read_text())['clientIngressHost']=='192.0.2.1'
    execute('registry',read)
    assert not journal.exists() and json.loads((state/'settings.json').read_text())==settings
    assert json.loads((state/'inventory-tunnels.json').read_text())==[]
    assert json.loads((state/'tunnel-hosts.json').read_text())=={}
    execute('registry',payload)
    changed=json.loads((state/'settings.json').read_text());changed['dns']={'preset':'custom'};put('settings.json',changed)
    restore={**payload,'operation':'restore'}
    execute('registry',restore)
    restored=json.loads((state/'settings.json').read_text())
    assert restored['clientIngressHost']=='old.example' and restored['dns']=={'preset':'custom'}
    execute('registry',payload)
    changed=json.loads((state/'settings.json').read_text());changed['clientIngressHost']='newer.example';put('settings.json',changed)
    rejected=execute('registry',restore,expected=1)
    assert 'Newer client ingress' in rejected.stderr
    assert json.loads((state/'settings.json').read_text())['clientIngressHost']=='newer.example'
    record={'id':'test-registration','definition':definition,'attempted':[],'snapshots':[]}
    execute('transaction',{'operation':'begin','record':record})
    assert execute('transaction',{'operation':'load'})['record']==record
    execute('transaction',{'operation':'clear','id':record['id']})
    assert not (state/'tunnel-registration-pending.json').exists()
assert before==production_hashes(), 'Production VPN state changed'
print(json.dumps({'result':'PASS','sourceHashes':source_hashes,'sigkillAfterSettingsWrite':True,'privateJournal':True,'threeFilesRecovered':True,'otherSettingsPreserved':True,'newerIngressRejected':True,'posixJournalClearExecuted':True,'productionStatePreserved':True,'temporaryStateRemoved':not root.exists()}))
