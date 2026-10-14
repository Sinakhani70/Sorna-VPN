"""Exercise persistent participant claims on Linux, without activating any service."""
import hashlib,json,os,pathlib,subprocess,sys,tempfile

request=json.load(sys.stdin)
assert set(request)=={'control_plane.py','tunnel_config.py','tunnel_deploy.py','tunnel_binary.py','tunnel_firewall.py'}
assert os.name=='posix'
production=pathlib.Path('/etc/sorna')
names=['settings.json','clients.json','xray.json','inventory-tunnels.json','tunnel-creation-reservations.json']
def hashes():
    return {name:hashlib.sha256((production/name).read_bytes()).hexdigest() if (production/name).is_file() else None for name in names}
before=hashes()
with tempfile.TemporaryDirectory(prefix='sorna-reservation-smoke-',dir='/root') as directory:
    root=pathlib.Path(directory);root.chmod(0o700);state=root/'state';state.mkdir(mode=0o700)
    for name,source in request.items():
        path=root/name;path.write_text(source);path.chmod(0o600)
    (state/'settings.json').write_text(json.dumps({'nodeId':'main','host':'192.0.2.2','selectedProtocolIds':['wireguard'],'ports':{'wireguard':51820}}))
    (state/'inventory-peers.json').write_text(json.dumps([{'nodeId':'entry','host':'192.0.2.1'}]))
    definition={'id':'reserved-smoke','name':'Private smoke','managedInstanceId':'reserved-smoke','type':'reverse','entryServerId':'entry','exitServerId':'main','ports':{'wireguard':51821},'targetPorts':{'wireguard':51820},'protocolTypes':{},'relayPort':24444,'entryGeneration':'generation-'+'a'*24,'exitGeneration':'generation-'+'b'*24}
    runner=root/'runner.py'
    runner.write_text('''import json,pathlib,sys,os,signal
import control_plane as p,tunnel_deploy as worker
root=pathlib.Path(__file__).parent
p.ROOT=root/'state';worker.ROOT=p.ROOT/'tunnel';worker.UNIT=root/'units'/'sorna-tunnel.service'
if len(sys.argv)>1 and sys.argv[1]=='kill-before-registry':
 original=p.save
 def interrupted(name,value):
  if name=='inventory-tunnels.json':os.kill(os.getpid(),signal.SIGKILL)
  original(name,value)
 p.save=interrupted
print(json.dumps(p.tunnel_worker_request(json.load(sys.stdin))))
''')
    def run(payload,success=True,kill=False):
        result=subprocess.run([sys.executable,str(runner)]+(['kill-before-registry'] if kill else []),input=json.dumps({'id':'reserved-smoke','payload':payload}),capture_output=True,text=True,timeout=20)
        if kill:
            assert result.returncode==-9,'Rollback child was not SIGKILLed'
            return
        assert (result.returncode==0)==success,'Unexpected reservation child status'
        return json.loads(result.stdout) if success else None
    payload={'operation':'reserve-creation','definition':definition}
    assert run(payload)['reserved'] is True
    claim=state/'tunnel-creation-reservations.json';first=claim.read_bytes()
    assert claim.stat().st_mode&0o777==0o600
    assert run(payload)['generation']==definition['exitGeneration'] and claim.read_bytes()==first
    run({'operation':'reserve-creation','definition':{**definition,'name':'Changed claim'}},False)
    assert claim.read_bytes()==first
    stage={'operation':'stage','generation':definition['entryGeneration']}
    run(stage,False)
    run({'operation':'commit-creation','generation':definition['exitGeneration']},False)
    assert not (state/'tunnels').exists() and not (root/'units').exists()
    assert not (state/'inventory-tunnels.json').exists()
    p=state/'inventory-peers.json';p.write_text(json.dumps([{'nodeId':'entry','host':'192.0.2.99'}]))
    run({'operation':'health'},False)
    # Model an acknowledged participant registry followed by coordinator failure.
    # This is fault-injected private state, not a successful live service commit.
    registry={**definition,'exitServerIds':['main'],'multiExitStrategy':'round-robin'}
    other={'id':'other','managedInstanceId':'other'}
    (state/'inventory-tunnels.json').write_text(json.dumps([other,registry]))
    rollback={'operation':'rollback-creation','generation':definition['exitGeneration']}
    run(rollback,False,kill=True)
    assert json.loads(claim.read_text())['reserved-smoke']['cancellation']=='cancelling'
    assert len(json.loads((state/'inventory-tunnels.json').read_text()))==2
    assert run(rollback)['cancelled'] is True
    assert run(rollback)['cancelled'] is True
    assert json.loads((state/'inventory-tunnels.json').read_text())==[other]
    cancellation={'operation':'cancel-creation','generation':definition['exitGeneration']}
    assert run(cancellation)['cancelled'] is True
    assert run(cancellation)['cancelled'] is True
    cancelled=json.loads(claim.read_text())['reserved-smoke']
    assert cancelled['cancellation']=='cancelled'
    run(payload,False)
    assert hashes()==before
    result={'result':'PASS','sourceHashes':{name:hashlib.sha256(source.encode()).hexdigest() for name,source in request.items()},'persistentRetryAcrossProcesses':True,'privateReservation':True,'changedClaimRejected':True,'wrongGenerationRejected':True,'unstagedCommitRejected':True,'changedPinnedHostRejected':True,'durableIdempotentCancellation':True,'sigkillBeforeRegistryRemovalRecovered':True,'otherRegistryPreserved':True,'cancelledIdentifierReuseRejected':True,'noServiceCreated':True,'privateRegistryFaultInjected':True,'productionStatePreserved':True}
assert not root.exists()
result['temporaryStateRemoved']=True
print(json.dumps(result))
