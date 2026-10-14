"""Exercise the installed inventory worker through isolated loopback OpenSSH."""
import hashlib,json,pathlib,socket,subprocess,sys,tempfile,time
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p

state=pathlib.Path('/etc/sorna')
settings=json.loads((state/'settings.json').read_text())
assert settings.get('host')=='10.0.2.15', 'Validation guest required'
assert 'DataSourceNoCloud' in pathlib.Path('/var/lib/cloud/instance/datasource').read_text()
def hashes():
    return {name:hashlib.sha256((state/name).read_bytes()).hexdigest() for name in ['settings.json','clients.json','xray.json']}
before=hashes();process=None;original=p.ROOT
with tempfile.TemporaryDirectory(prefix='sorna-inventory-ssh-',dir='/root') as directory:
    root=pathlib.Path(directory);root.chmod(0o700)
    try:
        for name in ['host','inventory_ed25519']:
            subprocess.run(['ssh-keygen','-q','-t','ed25519','-N','','-f',str(root/name)],check=True,capture_output=True,timeout=60)
        authorized=root/'authorized_keys'
        authorized.write_text((root/'inventory_ed25519.pub').read_text());authorized.chmod(0o600)
        with socket.socket() as reservation:
            reservation.bind(('127.0.0.1',0));port=reservation.getsockname()[1]
        config=root/'sshd_config'
        config.write_text(f'''Port {port}
ListenAddress 127.0.0.1
HostKey {root/'host'}
PidFile {root/'pid'}
AuthorizedKeysFile {authorized}
PermitRootLogin prohibit-password
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM yes
AllowUsers root
DisableForwarding yes
ForceCommand /usr/bin/python3 /usr/local/lib/sorna/control_plane.py inventory-worker
''')
        subprocess.run(['/usr/sbin/sshd','-t','-f',str(config)],check=True,capture_output=True,timeout=30)
        process=subprocess.Popen(['/usr/sbin/sshd','-D','-e','-f',str(config)],stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
        deadline=time.monotonic()+60
        while True:
            if process.poll() is not None:raise RuntimeError('Isolated SSH daemon exited')
            try:
                with socket.create_connection(('127.0.0.1',port),timeout=1):break
            except OSError:
                if time.monotonic()>deadline:raise RuntimeError('Isolated SSH daemon did not start')
                time.sleep(.2)
        p.ROOT=root
        public=' '.join((root/'host.pub').read_text().split()[:2])
        known=root/'inventory_known_hosts';known.write_text(f'[127.0.0.1]:{port} {public}\n');known.chmod(0o600)
        peer={'nodeId':settings.get('nodeId','main'),'host':'127.0.0.1','port':port,'username':'root'}
        started=time.monotonic()
        try:value=p.inventory_peer_read(peer,servers_only=True)
        except Exception as error:
            process.terminate()
            try:_,diagnostic=process.communicate(timeout=10)
            except subprocess.TimeoutExpired:process.kill();_,diagnostic=process.communicate(timeout=10)
            raise RuntimeError('Isolated SSH diagnostic: '+diagnostic.decode(errors='replace')[-2000:]) from error
        duration=round((time.monotonic()-started)*1000)
        assert set(value)=={'servers'} and value['servers'][0]['status']=='healthy'
        wrong=' '.join((root/'inventory_ed25519.pub').read_text().split()[:2])
        known.write_text(f'[127.0.0.1]:{port} {wrong}\n')
        rejected=False
        try:p.inventory_peer_read(peer,servers_only=True)
        except ValueError:rejected=True
        assert rejected, 'Mismatched SSH host key was accepted'
    finally:
        p.ROOT=original
        if process:
            process.terminate()
            try:process.wait(timeout=10)
            except subprocess.TimeoutExpired:process.kill();process.wait(timeout=10)
            process.stderr.close()
assert before==hashes(), 'Guest configuration changed'
print(json.dumps({'result':'PASS','realPinnedSsh':True,'restrictedWorker':True,'hostMismatchRejected':rejected,'durationMs':duration,'statePreserved':True,'isolatedSshStopped':process.poll() is not None}))
