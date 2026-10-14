"""Run over root SSH on the test Ubuntu host; no credentials are printed.

An isolated client namespace uses a real WireGuard interface whose UDP socket
remains in the host namespace. This tests encryption and server forwarding/NAT,
not external Internet reachability of the public UDP listener.
"""
import json
import os
import pathlib
import secrets
import socket
import subprocess
import sys
import tempfile

sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as plane

def run(args):
    result=subprocess.run(args,text=True,capture_output=True,timeout=45)
    if result.returncode:raise RuntimeError(args[0]+' failed: '+result.stderr[:1200])
    return result.stdout

def main():
    client_id=sys.argv[1]
    account=next((row for row in plane.rpc('getClients',[]) if row['id']==client_id),None)
    if not account or account['status']!='ACTIVE' or not account.get('wgPrivateKey'):raise ValueError('An active explicit WireGuard test account is required')
    settings=plane.load('settings.json')
    public=run(['wg','show','sorna0','public-key']).strip()
    destination=socket.gethostbyname('example.com')
    suffix=secrets.token_hex(4);namespace='sorna-test-'+suffix;interface='snt'+suffix
    namespace_created=False;interface_created=False;moved=False
    try:
        run(['ip','netns','add',namespace]);namespace_created=True
        run(['ip','link','add',interface,'type','wireguard']);interface_created=True
        run(['ip','link','set',interface,'netns',namespace]);moved=True
        with tempfile.TemporaryDirectory(prefix='sorna-wg-test-',dir='/run') as folder:
            import re
            exported=account['wireguardConfig']
            selected_route=len(sys.argv)>2 and sys.argv[2]=='--selected-route'
            if len(sys.argv)>4:
                bundle=plane.rpc('getClientProfileBundle',[client_id])
                exported=next(profile['wireguardConfig'] for profile in bundle['profiles'] if profile.get('tunnelId')==sys.argv[4])
            if 'MTU = 1280\n' not in exported:raise RuntimeError('Exported client MTU is not 1280')
            # Keep the exact exported profile except the loopback-only test endpoint.
            profile=pathlib.Path(folder)/'client.conf'
            endpoint=sys.argv[2] if len(sys.argv)>2 and not selected_route else '127.0.0.1'
            if len(sys.argv)>4 or selected_route:
                match=re.search(r'^Endpoint\s*=\s*([^:]+):(\d+)\s*$',exported,flags=re.MULTILINE)
                if not match:raise ValueError('Expected an exported IPv4 tunnel endpoint')
                endpoint=match[1]
            import ipaddress
            endpoint=str(ipaddress.IPv4Address(endpoint))
            profile.write_text(exported if len(sys.argv)>4 or selected_route else re.sub(r'^Endpoint\s*=.*$', 'Endpoint = '+endpoint+':'+str(int(sys.argv[3]) if len(sys.argv)>3 else settings['ports']['wireguard']),exported,flags=re.MULTILINE),encoding='utf-8');profile.chmod(0o600)
            stripped=pathlib.Path(folder)/'stripped';stripped.write_text(run(['wg-quick','strip',str(profile)]),encoding='utf-8');stripped.chmod(0o600)
            run(['ip','netns','exec',namespace,'wg','setconf',interface,str(stripped)])
        run(['ip','-n',namespace,'link','set','lo','up'])
        run(['ip','-n',namespace,'addr','add',account['wgAllowedIps'],'dev',interface])
        run(['ip','-n',namespace,'link','set',interface,'mtu','1280','up'])
        run(['ip','-n',namespace,'route','add','default','dev',interface])
        body=run(['ip','netns','exec',namespace,'curl','--silent','--show-error','--fail','--max-time','30','--noproxy','*','--resolve','example.com:80:'+destination,'http://example.com/'])
        if 'Example Domain' not in body:raise RuntimeError('Unexpected response through WireGuard')
        handshake=run(['ip','netns','exec',namespace,'wg','show',interface,'latest-handshakes']).split()
        transfer=run(['ip','netns','exec',namespace,'wg','show',interface,'transfer']).split()
        if len(handshake)<2 or int(handshake[1])<=0 or len(transfer)<3 or min(int(transfer[1]),int(transfer[2]))<=0:raise RuntimeError('WireGuard handshake/counter verification failed')
        print(json.dumps({'result':'PASS','clientId':client_id,'encryptedHandshake':True,'externalHttpResponseValidated':True,'rxBytes':int(transfer[1]),'txBytes':int(transfer[2]),'endpoint':endpoint,'scope':'isolated Ubuntu client through public remote entry' if endpoint!='127.0.0.1' else 'isolated client namespace on Ubuntu; public UDP reachability not tested'}))
    finally:
        if namespace_created:run(['ip','netns','delete',namespace])
        if interface_created and not moved:run(['ip','link','delete',interface])

if __name__=='__main__':main()
