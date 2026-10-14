"""Read-only installer process-tree and bounded log observation; no arguments."""
import json
import pathlib
import subprocess

output=subprocess.check_output(['ps','-eo','pid,ppid,etime,stat,pcpu,wchan:18,comm','--no-headers'],text=True,timeout=15)
rows=[line.split(None,6) for line in output.splitlines()]
rows=[row for row in rows if len(row)==7]
selected={row[0] for row in rows if row[6] in ['apt-get','dpkg','update-ca-certificates','appstreamcli','python3']}
for _ in range(len(rows)):
    children={row[0] for row in rows if row[1] in selected}
    if children<=selected:break
    selected.update(children)
processes=[]
for row in rows:
    if row[0] not in selected:continue
    pid,parent,elapsed,state,cpu,wait,command=row
    item=dict(pid=int(pid),parent=int(parent),elapsed=elapsed,state=state,cpu=cpu,wait=wait,command=command)
    try:
        io=pathlib.Path('/proc',pid,'io').read_text().splitlines()
        item['io']={key:int(value) for key,value in (line.split(':',1) for line in io) if key in ['rchar','wchar','read_bytes','write_bytes']}
    except (OSError,ValueError):item['ioUnavailable']=True
    processes.append(item)
logs={}
for name in ['update.log','upgrade.log']:
    file=pathlib.Path('/root/sorna vpn')/name
    if file.is_file():
        with file.open('rb') as handle:
            handle.seek(max(0,file.stat().st_size-8192))
            logs[name]=handle.read().decode(errors='replace').splitlines()[-4:]
locks=subprocess.run(['lslocks','--json','--output','PID,COMMAND,PATH,MODE'],capture_output=True,text=True,timeout=15)
installation_locks=[]
if locks.returncode==0:
    installation_locks=[row for row in json.loads(locks.stdout).get('locks',[]) if row.get('path')=='/etc/sorna/installation-access.lock']
tunnels=subprocess.run(['systemctl','list-units','--all','--no-pager','--no-legend','sorna-tunnel-validation-*.service'],capture_output=True,text=True,timeout=15)
preparation_status=None
status_path=pathlib.Path('/root/sorna vpn/prepare-status.json')
if status_path.is_file() and not status_path.is_symlink():
    raw=status_path.read_bytes()
    if len(raw)<=8192:
        status=json.loads(raw)
        preparation_status={key:status[key] for key in ['runId','pid','startedAt','updatedAt','stage','status','failedStage','sourceSha256'] if key in status}
provision_status=None
status_path=pathlib.Path('/root/sorna vpn/provision-status.json')
if status_path.is_file() and not status_path.is_symlink():
    raw=status_path.read_bytes()
    if len(raw)<=8192:
        status=json.loads(raw)
        provision_status={key:status[key] for key in ['runId','pid','startedAt','updatedAt','stage','status','overallStatus','failedStage','sourceSha256'] if key in status}
installation_state=None
record_path=pathlib.Path('/etc/sorna/installation.json')
if record_path.is_file() and not record_path.is_symlink() and record_path.stat().st_size<=8192:
    record=json.loads(record_path.read_text())
    installation_state={key:record[key] for key in ['state','version'] if key in record}
units=['sorna-agent','nginx','sorna-xray','sorna-hysteria','wg-quick@sorna0','sorna-sshd','sorna-sshd-tls','sorna-stunnel']
services={unit:subprocess.run(['systemctl','is-active',unit],capture_output=True,text=True,timeout=10).stdout.strip() for unit in units}
print(json.dumps({'processes':processes[:30],'logs':logs,'preparationStatus':preparation_status,'provisionStatus':provision_status,'installationState':installation_state,'serviceStates':services,'load':pathlib.Path('/proc/loadavg').read_text().strip(),'installationLocks':installation_locks,'validationTunnelUnits':tunnels.stdout[-4000:]}))
