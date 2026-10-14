"""Actual Ubuntu Xray traffic, installed geodata, isolated loopback destinations."""
import hashlib,http.server,json,os,pathlib,socket,subprocess,tempfile,threading,time,ipaddress

def main(plane):
    root=pathlib.Path('/etc/sorna');names=['settings.json','clients.json','xray.json','country-routing.json']
    def hashes():return {name:hashlib.sha256((root/name).read_bytes()).hexdigest() if (root/name).exists() else None for name in names}
    before=hashes();servers=[];process=None;checks=[];country_ips={}
    for field,wire,entry in plane.protobuf_fields((root/'geoip.dat').read_bytes()):
        if field!=1 or wire!=2:continue
        fields=list(plane.protobuf_fields(entry));code=next((bytes(value).decode('ascii').lower() for number,kind,value in fields if number==1 and kind==2),None)
        if code not in ['ir','ru']:continue
        for number,kind,cidr in fields:
            if number!=2 or kind!=2:continue
            address=next((bytes(value) for nested,nested_kind,value in plane.protobuf_fields(cidr) if nested==1 and nested_kind==2),b'')
            if len(address)==4 and ipaddress.ip_address(address).is_global:
                country_ips[code]=str(ipaddress.ip_address(address));break
    if set(country_ips)!={'ir','ru'}:raise RuntimeError('Installed public IPv4 country samples unavailable')
    class Target(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.server.hits+=1;self.send_response(200);self.end_headers();self.wfile.write(self.server.marker.encode())
        def log_message(self,*args):pass
    try:
        for marker in ['COUNTRY_DIRECT_TARGET','COUNTRY_DEFAULT_TARGET']:
            server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Target);server.hits=0;server.marker=marker
            threading.Thread(target=server.serve_forever,daemon=True).start();servers.append(server)
        with tempfile.TemporaryDirectory(prefix='sorna-country-runtime-',dir='/run') as folder:
            for modes in [('direct','block'),('vpn','direct'),('block','vpn')]:
                with socket.socket() as reservation:reservation.bind(('127.0.0.1',0));port=reservation.getsockname()[1]
                cfg={'log':{'loglevel':'warning'},'inbounds':[{'tag':'isolated-country-test','listen':'127.0.0.1','port':port,'protocol':'socks','settings':{'auth':'noauth','udp':False}}],
                     'outbounds':[{'tag':tag,'protocol':'freedom','settings':{'redirect':'127.0.0.1:'+str(server.server_port)}} for tag,server in zip(['direct','proxy'],servers)]+[{'tag':'block','protocol':'blackhole'}],
                     'routing':{'domainStrategy':'AsIs','rules':[{'ruleTag':'sorna-default','outboundTag':'proxy','network':'tcp,udp'}]}}
                state={code:{'mode':mode,'dnsMode':'remote'} for code,mode in zip(['ir','ru'],modes)}
                cfg['routing']['rules']=plane.country_rules(state,cfg)+cfg['routing']['rules']
                path=pathlib.Path(folder)/'xray.json'
                with os.fdopen(os.open(path,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600),'w') as handle:json.dump(cfg,handle)
                with (pathlib.Path(folder)/'runtime.log').open('wb') as log:
                    process=subprocess.Popen(['/usr/local/bin/xray','run','-config',str(path)],stdout=log,stderr=log,env={**os.environ,'XRAY_LOCATION_ASSET':str(root)})
                    deadline=time.monotonic()+10
                    while True:
                        if process.poll() is not None:raise RuntimeError('Isolated Xray exited before readiness')
                        try:
                            with socket.create_connection(('127.0.0.1',port),timeout=.2):break
                        except OSError:
                            if time.monotonic()>deadline:raise RuntimeError('Isolated Xray readiness timeout')
                            time.sleep(.05)
                    cases=[('blogfa.com',modes[0],'geosite'),('yandex.ru',modes[1],'geosite'),('example.com','vpn','default'),(country_ips['ir'],modes[0],'geoip'),(country_ips['ru'],modes[1],'geoip'),('198.18.0.1','vpn','default')]
                    for domain,mode,match_type in cases:
                        old=[server.hits for server in servers]
                        result=subprocess.run(['curl','--silent','--show-error','--max-time','6','--noproxy','','--proxy','socks5h://127.0.0.1:'+str(port),'http://'+domain+':18080/'],capture_output=True,timeout=10)
                        delta=[server.hits-value for server,value in zip(servers,old)]
                        expected=[1,0] if mode=='direct' else [0,1] if mode=='vpn' else [0,0]
                        if delta!=expected:raise RuntimeError('Country route reached incorrect target: '+domain+' '+mode)
                        if mode=='block':
                            if result.returncode==0 or result.stdout:raise RuntimeError('Blocked route unexpectedly succeeded')
                        elif result.returncode or servers[0 if mode=='direct' else 1].marker.encode() not in result.stdout:raise RuntimeError('Allowed route HTTP response missing')
                        checks.append({'destination':domain,'matchType':match_type,'mode':mode,'targetHits':delta,'result':'PASS'})
                    process.terminate();process.wait(timeout=10);process=None
        if hashes()!=before:raise RuntimeError('Production state changed during isolated country test')
        return {'result':'PASS','checks':checks,'productionStatePreserved':True,'scope':'Actual installed Ubuntu Xray and GeoSite routing with loopback-only targets; remote DNS and public client transport not tested'}
    finally:
        if process is not None and process.poll() is None:
            process.terminate()
            try:process.wait(timeout=10)
            except subprocess.TimeoutExpired:process.kill();process.wait(timeout=5)
        for server in servers:server.shutdown();server.server_close()
