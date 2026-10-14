"""Finish only the owned fixture's module restoration after verified cleanup."""
import hashlib,json,os,pathlib,sys,time,urllib.request
data=json.load(sys.stdin);source=data.get('candidateSource')
if not isinstance(source,str):raise ValueError('Known candidate source required')
sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p
module=pathlib.Path('/usr/local/lib/sorna/control_plane.py');journal=p.ROOT/'custom-registry-smoke.json'
with p.locked_state():
    record=p.load(journal.name,{})
    if not record or p.load('settings.json',{}).get('host')!='10.0.2.15':raise ValueError('Owned isolated fixture journal required')
    if module.is_symlink() or module.read_bytes()!=source.encode('utf-8'):raise ValueError('Installed module differs from the known candidate; refusing restoration')
    if p.load('clients.json',[]) or p.load('client-creations.json',{}) or p.load('xray-inbound-change.json',{}):raise ValueError('Account or inbound cleanup remains incomplete')
    if p.load('settings.json',{})!=record['oldSettings'] or p.load('xray.json',{})!=record['oldConfig'] or p.FIREWALL_SCRIPT.read_text()!=record['oldFirewall']:raise ValueError('Original configuration has not been restored')
    tag=record.get('fixtureTag')
    if tag!='ssh-registry-smoke' or 'sorna-xray:'+tag in p.command(['iptables','-w','10','-S','INPUT']):raise ValueError('Fixture firewall rule remains or ownership differs')
    old=record['oldModule'];compile(old,str(module),'exec')
    temporary=module.with_suffix('.recovery.tmp')
    try:
        with temporary.open('wb') as stream:
            os.chmod(temporary,0o644);stream.write(old.encode('utf-8'));stream.flush();os.fsync(stream.fileno())
        temporary.replace(module)
    finally:temporary.unlink(missing_ok=True)
    if module.read_bytes()!=old.encode('utf-8'):raise ValueError('Saved module restoration failed')
p.command(['systemctl','start','sorna-agent']);p.command(['systemctl','is-active','--quiet','sorna-agent'])
deadline=time.monotonic()+30
while True:
    try:
        with urllib.request.urlopen('http://127.0.0.1:8091/api/health',timeout=2) as response:
            if response.status==200:break
    except Exception:
        if time.monotonic()>deadline:raise ValueError('Restored agent HTTP health failed; fixture journal retained')
        time.sleep(.5)
with p.locked_state():journal.unlink()
print(json.dumps({'result':'PASS','accountsAbsent':True,'originalConfigurationVerified':True,'fixtureFirewallAbsent':True,'savedModuleRestored':True,'agentHealthy':True,'fixtureJournalCleared':True,'restoredModuleSha256':hashlib.sha256(module.read_bytes()).hexdigest(),'scope':'Finish owned disposable guest fixture cleanup; saved source text restoration, no claim about pre-fixture line-ending bytes'}))
