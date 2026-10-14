"""Eight real protocol paths in the disposable guest; public reachability excluded."""
import contextlib, io, json, os, pathlib, secrets, subprocess, sys, tempfile
from urllib.parse import urlsplit, parse_qs, unquote
stage='initialization'

def main():
    global stage
    data=json.load(sys.stdin)
    base={'__name__':'sorna_base_validation'}
    exec(compile(data['baseSource'],'fresh-protocol-server-smoke.py','exec'),base)
    previous_stdin=sys.stdin
    capture=io.StringIO()
    try:
        sys.stdin=io.StringIO(json.dumps({**data,'includeAdditional':True}))
        stage='REALITY, SSH and WireGuard'
        with contextlib.redirect_stdout(capture):base['main']()
    finally:sys.stdin=previous_stdin
    result=json.loads(capture.getvalue().strip().splitlines()[-1])
    p=base['p'];run=base['run'];ready=base['ready'];stop=base['stop'];free_port=base['free_port'];external_http=base['external_http']
    before={row['id'] for row in p.load('clients.json',[])}
    created=[];processes=[]
    ca='/usr/local/share/ca-certificates/sorna-disposable-validation.crt'
    if not pathlib.Path(ca).is_file():raise ValueError('Guest-only validation CA required')
    try:
        account=p.rpc('createClient',[{'name':'Temporary additional protocol validation','protocols':['vless-ws-tls','trojan-tls','shadowsocks-2022','hysteria2'],'webCreationOperation':secrets.token_hex(16)}])
        created.append(account['id'])
        with tempfile.TemporaryDirectory(prefix='sorna-protocol-validation-',dir='/root') as folder:
            root=pathlib.Path(folder)
            for tag in ['vless-ws-tls','trojan-tls','shadowsocks-2022','hysteria2']:
                stage=tag
                uri=urlsplit(next(row['uri'] for row in account['inboundLinks'] if row['tag']==tag))
                query={key:value[0] for key,value in parse_qs(uri.query).items()};port=free_port()
                if tag=='hysteria2':
                    config={'server':f'{uri.hostname}:{uri.port}','auth':unquote(uri.username),'tls':{'sni':query['sni'],'ca':ca,'insecure':False},'socks5':{'listen':f'127.0.0.1:{port}'}}
                    file=root/'hysteria-client.json';file.write_text(json.dumps(config));file.chmod(0o600)
                    process=subprocess.Popen(['/usr/local/bin/sorna-hysteria','client','--config',str(file)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
                else:
                    if tag=='shadowsocks-2022':
                        outbound={'protocol':'shadowsocks','settings':{'servers':[{'address':uri.hostname,'port':uri.port,'method':unquote(uri.username),'password':unquote(uri.password)}]}}
                    else:
                        tls={'serverName':query['sni'],'allowInsecure':False}
                        if query.get('alpn'):tls['alpn']=query['alpn'].split(',')
                        stream={'network':query.get('type','tcp'),'security':'tls','tlsSettings':tls}
                        if stream['network']=='ws':stream['wsSettings']={'path':query.get('path','/'),**({'host':query['host']} if query.get('host') else {})}
                        identity=unquote(uri.username)
                        settings={'servers':[{'address':uri.hostname,'port':uri.port,'password':identity}]} if tag=='trojan-tls' else {'vnext':[{'address':uri.hostname,'port':uri.port,'users':[{'id':identity,'encryption':'none'}]}]}
                        outbound={'protocol':'trojan' if tag=='trojan-tls' else 'vless','settings':settings,'streamSettings':stream}
                    config={'log':{'loglevel':'error'},'inbounds':[{'listen':'127.0.0.1','port':port,'protocol':'socks','settings':{'auth':'noauth','udp':False}}],'outbounds':[outbound]}
                    process=subprocess.Popen(['/usr/local/bin/xray','run','-config','stdin:'],stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,text=True)
                    process.stdin.write(json.dumps(config));process.stdin.close()
                processes.append(process)
                ready(process,port);external_http(port);stop(process);processes.remove(process)
                result['checks'][tag]={'result':'PASS','exportUsed':True,'externalHttp':True,'certificateVerificationEnabled':tag!='shadowsocks-2022'}
            stage='ssh-tls'
            tls_account=p.rpc('createClient',[{'name':'Temporary SSH TLS validation','protocols':['ssh-tls'],'webCreationOperation':secrets.token_hex(16)}])
            created.append(tls_account['id'])
            if tls_account.get('sshTransport')!='tls':raise ValueError('SSH TLS account export did not select TLS')
            local=free_port();socks=free_port();domain=p.load('settings.json')['domain']
            config=root/'stunnel-client.conf'
            config.write_text(f'foreground = yes\nclient = yes\n[validation]\naccept = 127.0.0.1:{local}\nconnect = {tls_account["serverIp"]}:{tls_account["sshPort"]}\nCAfile = {ca}\nverifyChain = yes\ncheckHost = {domain}\nsni = {domain}\n')
            config.chmod(0o600)
            wrapper=subprocess.Popen(['stunnel4',str(config)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);processes.append(wrapper);ready(wrapper,local)
            host=pathlib.Path('/etc/ssh/ssh_host_ed25519_key.pub').read_text().split()[:2]
            known=root/'known_hosts';known.write_text(f'[127.0.0.1]:{local} '+' '.join(host)+'\n');known.chmod(0o600)
            askpass=root/'askpass';askpass.write_text('#!/usr/bin/python3\nimport os\nprint(os.environ["SORNA_SMOKE_SSH_PASSWORD"])\n');askpass.chmod(0o700)
            env={**os.environ,'SSH_ASKPASS':str(askpass),'SSH_ASKPASS_REQUIRE':'force','DISPLAY':':sorna-validation','SORNA_SMOKE_SSH_PASSWORD':tls_account['sshPassword']}
            process=subprocess.Popen(['ssh','-F','/dev/null','-N','-D',f'127.0.0.1:{socks}','-p',str(local),'-o','PreferredAuthentications=password','-o','PubkeyAuthentication=no','-o','NumberOfPasswordPrompts=1','-o','ExitOnForwardFailure=yes','-o','StrictHostKeyChecking=yes','-o','GlobalKnownHostsFile=/dev/null','-o','UserKnownHostsFile='+str(known),tls_account['sshUsername']+'@127.0.0.1'],env=env,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            processes.append(process);ready(process,socks);external_http(socks)
            result['checks']['ssh-tls']={'result':'PASS','accountCredentialsUsed':True,'externalHttp':True,'hostKeyPinned':True,'certificateVerificationEnabled':True}
    finally:
        for process in reversed(processes):stop(process)
        for identifier in reversed(created):p.rpc('deleteClient',[identifier])
        if {row['id'] for row in p.load('clients.json',[])}!=before:raise RuntimeError('Additional protocol account cleanup failed')
    if len(result['checks'])!=8:raise ValueError('All eight protocol checks are required')
    result.update(temporaryAccountRemoved=True,priorAccountsPreserved=True,scope='Eight real protocol traffic paths in isolated Ubuntu guest; guest-only CA, public TLS trust, ACME and public inbound reachability excluded')
    print(json.dumps(result))

if __name__=='__main__':
    try:main()
    except Exception as error:raise RuntimeError('Protocol traffic validation failed at '+stage) from error
