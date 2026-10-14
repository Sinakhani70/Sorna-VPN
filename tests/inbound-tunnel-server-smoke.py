"""Reversible test: persist inbound route, use the account export unchanged, restore."""
import json,socket,subprocess,sys,time
from urllib.parse import urlsplit,parse_qs
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p

def main():
    d=json.load(sys.stdin);inventory=p.rpc('getXrayInbounds',[])
    rows=[{'id':r['config']['tag'],'enable':r['enabled'],'sniffing':r['config'].get('sniffing',{'enabled':False}),'tunnelId':r.get('tunnelId','')} for r in inventory]
    original=json.loads(json.dumps(rows));changed=None;core=None
    try:
        next(r for r in rows if r['id']=='vless-reality')['tunnelId']=d['tunnelId']
        p.rpc('applyXraySniffing',[rows,inventory[0]['configRevision']])
        updated=p.rpc('getXrayInbounds',[]);changed=updated[0]['configRevision']
        inbound=next(r for r in updated if r['config']['tag']=='vless-reality')
        if inbound['tunnelId']!=d['tunnelId'] or not inbound.get('realityPublicKey'):raise ValueError('Inbound route or REALITY public key missing')
        account=next(r for r in p.rpc('getClients',[]) if r['id']==d['clientId'])
        link=next(r for r in account['inboundLinks'] if r['tag']=='vless-reality')
        tunnel=next(r for r in p.rpc('getTunnels',[]) if r['id']==d['tunnelId'])
        uri=urlsplit(link['uri']);q={k:v[0] for k,v in parse_qs(uri.query).items()}
        if uri.port!=tunnel['ports']['vless-reality'] or link.get('tunnelId')!=d['tunnelId']:raise ValueError('Account export does not use persisted inbound tunnel')
        bundle=p.rpc('getClientProfileBundle',[d['clientId']])
        direct=next(r for r in bundle['profiles'] if not r.get('tunnelId'))
        if urlsplit(next(r for r in direct['links'] if r['tag']=='vless-reality')['uri']).port==uri.port:raise ValueError('Canonical direct bundle was rewritten')
        sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
        config={'log':{'loglevel':'error'},'inbounds':[{'listen':'127.0.0.1','port':port,'protocol':'socks','settings':{'auth':'noauth','udp':False}}],'outbounds':[{'protocol':'vless','settings':{'vnext':[{'address':uri.hostname,'port':uri.port,'users':[{'id':uri.username,'encryption':'none','flow':q.get('flow','')}]}]},'streamSettings':{'network':'tcp','security':'reality','realitySettings':{'serverName':q['sni'],'fingerprint':q.get('fp','chrome'),'publicKey':q['pbk'],'shortId':q.get('sid','')}}}]}
        core=subprocess.Popen(['/usr/local/bin/xray','run','-config','stdin:'],stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,text=True)
        core.stdin.write(json.dumps(config));core.stdin.close();deadline=time.monotonic()+10
        while True:
            try:
                with socket.create_connection(('127.0.0.1',port),timeout=.5):break
            except OSError:
                if core.poll() is not None or time.monotonic()>deadline:raise ValueError('Client core did not start')
                time.sleep(.1)
        response=subprocess.run(['curl','--silent','--show-error','--fail','--max-time','30','--socks5-hostname',f'127.0.0.1:{port}','http://example.com/'],capture_output=True,text=True,timeout=40)
        if response.returncode or 'Example Domain' not in response.stdout:raise ValueError('Real selected inbound tunnel traffic failed')
        report={'result':'PASS','endpoint':uri.hostname,'port':uri.port,'persistedInboundSelection':True,'accountExportUnchanged':True,'realExternalTraffic':True,'directBundlePreserved':True,'realityPublicKeyLoaded':True}
    finally:
        if core:
            core.terminate()
            try:core.wait(timeout=5)
            except subprocess.TimeoutExpired:core.kill();core.wait(timeout=5)
        if changed:
            counters,available=p.traffic_counters(p.load('settings.json',{}))
            measurements={source:measurement for (identifier,source),measurement in counters.items() if identifier==d['clientId'] and source.startswith('xray-')}
            p.rpc('applyXraySniffing',[original,changed])
            saved=p.load('client-usage.json',{}).get(d['clientId'],{}).get('sources',{})
            restored=p.rpc('getXrayInbounds',[])
            for row in restored:
                if row.get('tunnelId','')!=next(r['tunnelId'] for r in original if r['id']==row['config']['tag']):raise ValueError('Original inbound route was not restored')
            if not measurements or not any(value for epoch,value in measurements.values()):raise ValueError('Real account traffic counters are unavailable')
            if any(saved.get(source,{}).get('epoch')!=epoch or saved.get(source,{}).get('value',-1)<value for source,(epoch,value) in measurements.items()):raise ValueError('Listener restart lost measured account traffic')
    report['restored']=True;report['trafficRecordedBeforeRestart']=True;print(json.dumps(report))

if __name__=='__main__':main()
