"""Run the actual installer clock preparation only in the disposable guest."""
import hashlib,json,pathlib,sys,types,subprocess
data=json.load(sys.stdin);source=data.get('clockSource')
if not isinstance(source,str):raise ValueError('Explicit clock preparation source required')
settings=json.loads(pathlib.Path('/etc/sorna/settings.json').read_text())
if settings.get('host')!='10.0.2.15':raise ValueError('Disposable validation guest required')
p=types.ModuleType('clock_candidate');exec(compile(source,'clock-candidate','exec'),p.__dict__)
p.prepare_clock()
state=subprocess.run(['timedatectl','show','--property=NTPSynchronized','--value'],capture_output=True,text=True,check=True,timeout=15).stdout.strip()
if state!='yes':raise ValueError('Clock readiness was not retained')
print(json.dumps({'result':'PASS','clockSourceSha256':hashlib.sha256(source.encode()).hexdigest(),'ntpSynchronized':True,'scope':'Actual prepare_clock on existing disposable Ubuntu guest; update/upgrade and full installation not repeated'}))
