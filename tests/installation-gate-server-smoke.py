"""Exercise candidate Linux locks in a disposable directory, without deployment."""
import hashlib
import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import time
from unittest.mock import patch

sources=json.load(sys.stdin)
with tempfile.TemporaryDirectory(prefix='sorna-installation-gate-') as directory:
    root=pathlib.Path(directory)
    modules={}
    for name,key in [('plane','controlPlaneSource'),('provision','provisionSource')]:
        path=root/(name+'.py');path.write_text(sources[key])
        spec=importlib.util.spec_from_file_location(name,path)
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        module.ROOT=root;modules[name]=module
    plane=modules['plane'];provision=modules['provision']
    def child(kind,expected):
        code="""import importlib.util,pathlib,sys
spec=importlib.util.spec_from_file_location('candidate',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);m.ROOT=pathlib.Path(sys.argv[2])
try:
 with (m.installation_exclusive(timeout=0) if sys.argv[3]=='installation_exclusive' else m.installation_access()):pass
except (ValueError,RuntimeError):sys.exit(7)
"""
        result=subprocess.run([sys.executable,'-c',code,str(root/('plane.py' if kind=='installation_access' else 'provision.py')),str(root),kind],capture_output=True,timeout=15)
        assert result.returncode==expected,(kind,result.returncode,result.stderr.decode()[-300:])
    with plane.installation_access():
        child('installation_access',0)
        child('installation_exclusive',7)
    with provision.installation_exclusive():
        child('installation_access',7)
        child('installation_exclusive',7)
    child('installation_access',0)
    child('installation_exclusive',0)
    # A real separate process must wait for a reader, then acquire the lock.
    code="""import importlib.util,pathlib,sys
spec=importlib.util.spec_from_file_location('candidate',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);m.ROOT=pathlib.Path(sys.argv[2])
print('ready',flush=True)
with m.installation_exclusive(timeout=3):print('acquired',flush=True)
"""
    with plane.installation_access():
        waiting=subprocess.Popen([sys.executable,'-c',code,str(root/'provision.py'),str(root)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        assert waiting.stdout.readline().strip()=='ready'
        time.sleep(0.25)
        assert waiting.poll() is None,'Installer did not wait for the active reader'
    output,error=waiting.communicate(timeout=10)
    assert waiting.returncode==0 and output.strip()=='acquired',(output,error)
    try:
        with provision.installation_exclusive():raise RuntimeError('simulated interruption')
    except RuntimeError:pass
    child('installation_exclusive',0)
    (root/'installation.json').write_text(json.dumps({'state':'running'}))
    with patch.object(plane,'_rpc') as invoke:
        try:plane.rpc('getClients',[])
        except plane.InstallationInProgress:pass
        else:raise AssertionError('Maintenance did not block RPC')
        invoke.assert_not_called()
    (root/'installation.json').write_text(json.dumps({'state':'completed'}))
    child('installation_access',0)
print(json.dumps({'result':'PASS','sharedReaders':True,'exclusiveBlocksReadersAndInstallers':True,'activeReadersBlockInstaller':True,'installerWaitsForReaderThenAcquires':True,'exceptionReleasesLock':True,'maintenanceBlocksRpc':True,'controlPlaneSha256':hashlib.sha256(sources['controlPlaneSource'].encode()).hexdigest(),'provisionSha256':hashlib.sha256(sources['provisionSource'].encode()).hexdigest()}))
