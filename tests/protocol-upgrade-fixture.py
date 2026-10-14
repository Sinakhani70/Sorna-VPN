"""Persistent private fixture for an actual six-to-eight protocol guest upgrade."""
import hashlib,json,pathlib,secrets,sys,time
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p

def digest(value):return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':')).encode()).hexdigest()

def main():
    request=json.load(sys.stdin);action=request['action']
    if action not in ['prepare','resume','verify','cleanup']:raise ValueError('Unknown fixture action')
    settings=p.load('settings.json',{})
    if settings.get('host')!='10.0.2.15' or 'DataSourceNoCloud' not in pathlib.Path('/var/lib/cloud/instance/datasource').read_text():raise ValueError('Explicit isolated guest required')
    baseline={'vless-reality','vless-ws-tls','trojan-tls','wireguard','ssh-direct','ssh-tls'}
    fixture=p.load('protocol-upgrade-smoke.json',None)
    if action=='prepare':
        if set(settings.get('selectedProtocolIds',[]))!=baseline or p.load('installation.json',{}).get('state')!='completed':raise ValueError('Completed six-protocol baseline required')
        if fixture:raise ValueError('Existing fixture requires inspection; refusing another account')
        # Management SSH can be ready before recovery and VPN units finish boot.
        deadline=time.monotonic()+150
        while not all(p.service_health(settings).values()):
            if time.monotonic()>=deadline:raise ValueError('Baseline VPN services are not ready; no fixture account was created')
            time.sleep(2)
        prior=sorted(row['id'] for row in p.load('clients.json',[]))
        account=p.rpc('createClient',[{'name':'Preserved protocol upgrade fixture','protocols':['vless-reality','wireguard','ssh-direct'],'webCreationOperation':secrets.token_hex(16)}])
        # Save ownership immediately; a later snapshot error must not orphan it.
        fixture={'clientId':account['id'],'priorIds':prior,'phase':'created'};p.save('protocol-upgrade-smoke.json',fixture)
        client=next(row for row in p.load('clients.json',[]) if row['id']==account['id'])
        cfg=p.load('xray.json',{})
        fixture.update(phase='prepared',credentials=digest({key:client.get(key) for key in ['uuid','sshUsername','sshPassword','wgPrivateKey','wgPublicKey','wgPresharedKey','wgAllowedIps']}),inbounds={row['tag']:digest(row) for row in cfg['inbounds']},routing=digest(cfg.get('routing')),outbounds=digest(cfg.get('outbounds')))
        p.save('protocol-upgrade-smoke.json',fixture)
        print(json.dumps({'fixturePrepared':True,'priorAccountCount':len(prior),'baselineProtocols':sorted(baseline)}));return
    if not fixture or fixture.get('phase') not in ['prepared','verified']:raise ValueError('Prepared fixture required')
    clients=p.load('clients.json',[])
    if sorted(row['id'] for row in clients)!=sorted([*fixture['priorIds'],fixture['clientId']]):raise ValueError('Account inventory changed unexpectedly')
    if action=='cleanup':
        if fixture['phase']!='verified':raise ValueError('Verify upgrade before fixture cleanup')
        p.rpc('deleteClient',[fixture['clientId']])
        if sorted(row['id'] for row in p.load('clients.json',[]))!=fixture['priorIds']:raise ValueError('Fixture cleanup changed previous accounts')
        (p.ROOT/'protocol-upgrade-smoke.json').unlink()
        print(json.dumps({'temporaryFixtureRemoved':True,'priorAccountsPreserved':True}));return
    if action=='resume':
        if fixture['phase']!='prepared' or set(settings.get('selectedProtocolIds',[]))!=baseline:raise ValueError('Only a prepared unchanged six-protocol fixture can resume')
        if p.load('installation.json',{}).get('state')!='completed' or (p.ROOT/'protocol-additions.json').exists():raise ValueError('Partial upgrade requires separate recovery inspection')
    else:
        if set(settings.get('selectedProtocolIds',[]))!=baseline|{'shadowsocks-2022','hysteria2'}:raise ValueError('Eight installed protocols required')
        if p.load('installation.json',{}).get('state')!='completed' or (p.ROOT/'protocol-additions.json').exists():raise ValueError('Upgrade is incomplete')
    client=next(row for row in clients if row['id']==fixture['clientId'])
    if digest({key:client.get(key) for key in ['uuid','sshUsername','sshPassword','wgPrivateKey','wgPublicKey','wgPresharedKey','wgAllowedIps']})!=fixture['credentials']:raise ValueError('Existing account credentials changed')
    cfg=p.load('xray.json',{});actual={row['tag']:digest(row) for row in cfg['inbounds']}
    if any(actual.get(tag)!=value for tag,value in fixture['inbounds'].items()):raise ValueError('Existing inbound changed')
    if digest(cfg.get('routing'))!=fixture['routing'] or digest(cfg.get('outbounds'))!=fixture['outbounds']:raise ValueError('Existing routing changed')
    health=p.service_health(settings)
    if not all(health.values()):raise ValueError('Upgraded services are unhealthy')
    if action=='resume':
        print(json.dumps({'fixturePrepared':True,'fixtureResumed':True,'existingCredentialsPreserved':True,'existingInboundsAndRoutingPreserved':True}));return
    fixture['phase']='verified';p.save('protocol-upgrade-smoke.json',fixture)
    print(json.dumps({'upgradeCompleted':True,'eightProtocolsInstalled':True,'existingCredentialsPreserved':True,'existingInboundsAndRoutingPreserved':True,'serviceHealth':health}))

if __name__=='__main__':main()
