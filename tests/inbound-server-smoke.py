"""Reversible live activation and sniffing check on the explicit Ubuntu test host."""
import json
import socket
import sys
import time
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as plane

def main():
    names=['xray.json','disabled-inbounds.json','settings.json']
    with plane.locked_state():original={name:plane.load(name) for name in names}
    report={'checks':[]}
    try:
        inventory=plane.rpc('getXrayInbounds',[])
        target=next(row for row in inventory if row['config']['tag']=='vless-reality')
        rows=[{'id':row['config']['tag'],'enable':row['enabled'],'sniffing':row['config'].get('sniffing',{'enabled':False})} for row in inventory]
        selected=next(row for row in rows if row['id']=='vless-reality')
        selected['enable']=False
        plane.rpc('applyXraySniffing',[rows,target['configRevision']])
        with socket.socket() as connection:
            connection.settimeout(3)
            if connection.connect_ex(('127.0.0.1',target['config']['port']))==0:raise RuntimeError('Disabled listener still accepts connections')
        report['checks'].append({'name':'disable listener','status':'PASS','socketClosed':True})
        revision=plane.rpc('getXrayInbounds',[])[0]['configRevision']
        selected['enable']=True
        selected['sniffing']={**selected['sniffing'],'enabled':not selected['sniffing'].get('enabled',False)}
        plane.rpc('applyXraySniffing',[rows,revision])
        deadline=time.monotonic()+10
        while True:
            try:
                with socket.create_connection(('127.0.0.1',target['config']['port']),timeout=.5):pass
                break
            except OSError:
                if time.monotonic()>=deadline:raise
                time.sleep(.1)
        changed=next(row for row in plane.rpc('getXrayInbounds',[]) if row['config']['tag']=='vless-reality')
        if changed['config']['sniffing']!=selected['sniffing']:raise RuntimeError('Sniffing readback mismatch')
        report['checks'].append({'name':'enable and change sniffing','status':'PASS','socketOpen':True,'readbackVerified':True})
    finally:
        with plane.locked_state():
            for name,value in original.items():
                if value is None:(plane.ROOT/name).unlink(missing_ok=True)
                else:plane.save(name,value)
            plane.command(['systemctl','restart','sorna-xray'])
            plane.command(['systemctl','is-active','--quiet','sorna-xray'])
        report['restored']=True
    print(json.dumps(report))

if __name__=='__main__':main()
