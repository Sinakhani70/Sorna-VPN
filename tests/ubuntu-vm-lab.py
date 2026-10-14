"""Disposable real Ubuntu guest for installer validation; never provision the host."""
import hashlib,json,os,pathlib,shutil,subprocess,time,urllib.request
ROOT=pathlib.Path('/root/sorna vpn/validation-vm')
PROFILE=os.environ.get('SORNA_VALIDATION_PROFILE','historical')
PROFILES={'historical':('',22024,18424,18425,51824),'current-release':('-current-release',22026,18426,18427,51826),'all-protocols':('-all-protocols',22028,18428,18429,51828),'protocol-upgrade':('-protocol-upgrade',22030,18430,18431,51830),'input-framing':('-input-framing',22032,18432,18433,51832),'release-all-protocols':('-release-all-protocols',22034,18434,18435,51834)}
if PROFILE not in PROFILES:raise ValueError('Unknown validation lab profile')
SUFFIX,SSH_PORT,XRAY_PORT,PANEL_PORT,WG_PORT=PROFILES[PROFILE]
CURRENT=PROFILE!='historical'
ROOT=ROOT.with_name(ROOT.name+SUFFIX)
UNIT='sorna-validation-vm'+SUFFIX
IMAGE='noble-server-cloudimg-amd64.img'
BASE='https://cloud-images.ubuntu.com/noble/current/'

def run(args,**kwargs):
    return subprocess.run(args,check=True,text=True,capture_output=True,timeout=1200,**kwargs).stdout.strip()

def state(phase,**details):
    target=ROOT/'state.json';temporary=ROOT/'state.next'
    temporary.write_text(json.dumps({'phase':phase,'updatedAt':time.time(),**details}));temporary.chmod(0o600);temporary.replace(target)

def main():
    if os.geteuid()!=0:raise ValueError('Root required')
    if ROOT.is_symlink() or ROOT.parent.is_symlink():raise ValueError('Unsafe validation workspace')
    ROOT.mkdir(parents=True,mode=0o700,exist_ok=True);ROOT.chmod(0o700)
    if (ROOT/'guest.qcow2').exists():raise ValueError('Guest disk already exists; refusing to modify an existing installation')
    for port in [SSH_PORT,XRAY_PORT,PANEL_PORT,WG_PORT]:
        import socket
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM if port==WG_PORT else socket.SOCK_STREAM) as listener:
            listener.bind(('127.0.0.1',port))
    if CURRENT:
        available=int(next(line.split()[1] for line in pathlib.Path('/proc/meminfo').read_text().splitlines() if line.startswith('MemAvailable:')))*1024
        if available<2600*1024**2:raise ValueError('Insufficient available host memory for an isolated validation guest')
    if shutil.disk_usage(ROOT).free<8*1024**3:raise ValueError('Insufficient validation disk capacity')
    state('installing-lab-dependencies')
    run(['apt-get','install','-y','--no-install-recommends','qemu-system-x86','qemu-utils','cloud-image-utils'],env={**os.environ,'DEBIAN_FRONTEND':'noninteractive','NEEDRESTART_MODE':'l'})
    state('verifying-official-image')
    with urllib.request.urlopen(BASE+'SHA256SUMS',timeout=60) as response:checks=response.read(1024*1024).decode()
    expected=next(line.split()[0] for line in checks.splitlines() if line.split()[-1].lstrip('*')==IMAGE)
    image=ROOT/IMAGE
    def digest(file):
        result=hashlib.sha256()
        with file.open('rb') as handle:
            for block in iter(lambda:handle.read(1024*1024),b''):result.update(block)
        return result.hexdigest()
    if not image.exists() or digest(image)!=expected:
        state('downloading-official-image',source=BASE+IMAGE,sha256=expected)
        partial=ROOT/(IMAGE+'.part');size=0
        with urllib.request.urlopen(BASE+IMAGE,timeout=120) as response,partial.open('wb') as output:
            os.fchmod(output.fileno(),0o600)
            while True:
                block=response.read(1024*1024)
                if not block:break
                size+=len(block)
                if size>1536*1024**2:raise ValueError('Image exceeds validation download bound')
                output.write(block)
        if digest(partial)!=expected:raise ValueError('Official image digest mismatch')
        partial.replace(image)
    image.chmod(0o600)
    state('preparing-guest',imageSha256=expected)
    disk=ROOT/'guest.qcow2'
    if disk.exists():raise ValueError('Guest disk already exists; inspect before replacing')
    run(['qemu-img','create','-f','qcow2','-F','qcow2','-b',str(image),str(disk),'12G'])
    for name in ['client-key','host-key']:
        key=ROOT/name
        if not key.exists():run(['ssh-keygen','-q','-t','ed25519','-N','','-f',str(key)])
        key.chmod(0o600)
    user_data='#cloud-config\ndisable_root: false\nssh_pwauth: false\nssh_deletekeys: true\nssh_keys:\n  ed25519_private: |\n'+''.join('    '+line+'\n' for line in (ROOT/'host-key').read_text().splitlines())+'  ed25519_public: '+(ROOT/'host-key.pub').read_text().strip()+'\nusers:\n  - name: root\n    lock_passwd: true\n    ssh_authorized_keys:\n      - '+(ROOT/'client-key.pub').read_text().strip()+'\n'
    (ROOT/'user-data').write_text(user_data);(ROOT/'user-data').chmod(0o600)
    (ROOT/'meta-data').write_text('instance-id: sorna-validation-24\nlocal-hostname: sorna-validation-24\n')
    run(['cloud-localds',str(ROOT/'seed.img'),str(ROOT/'user-data'),str(ROOT/'meta-data')])
    (ROOT/'seed.img').chmod(0o600)
    args=['systemd-run','--unit='+UNIT,'--property=MemoryMax=2300M','--property=CPUQuota=150%','--property=RuntimeMaxSec=14400','qemu-system-x86_64','-machine','accel=tcg','-cpu','max','-smp','2','-m','1536','-display','none','-serial','file:'+str(ROOT/'console.log'),'-drive','file='+str(disk)+',if=virtio,format=qcow2','-drive','file='+str(ROOT/'seed.img')+',if=virtio,format=raw','-netdev',f'user,id=net0,hostfwd=tcp:127.0.0.1:{SSH_PORT}-:22,hostfwd=tcp:127.0.0.1:{XRAY_PORT}-:18443,hostfwd=tcp:127.0.0.1:{PANEL_PORT}-:18445,hostfwd=udp:127.0.0.1:{WG_PORT}-:51820','-device','virtio-net-pci,netdev=net0']
    run(args)
    state('guest-booting',imageSha256=expected,sshPort=SSH_PORT,scope='Isolated Ubuntu 24.04 amd64 software VM; host VPN untouched')

if __name__=='__main__':
    try:main()
    except Exception as error:
        if ROOT.is_dir():state('failed',error=str(error)[:500])
        raise
