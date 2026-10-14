"""Generate guest-only TLS material; never read a production certificate or key."""
import json
import pathlib
import subprocess
import tempfile

def main():
    # Both guards must hold before creating files or changing the guest trust store.
    if pathlib.Path('/etc/sorna/installation.json').exists():
        raise ValueError('A fresh, uninstalled validation guest is required')
    metadata = pathlib.Path('/var/lib/cloud/instance/datasource').read_text()
    if 'DataSourceNoCloud' not in metadata:
        raise ValueError('Explicit isolated NoCloud guest required')
    with tempfile.TemporaryDirectory(prefix='sorna-validation-tls-', dir='/root') as folder:
        root = pathlib.Path(folder)
        def run(args):
            return subprocess.run(args, check=True, capture_output=True, timeout=300 if args[0]=='update-ca-certificates' else 60)
        ca, key, leaf, csr = (root/name for name in ['ca.pem','leaf.key','leaf.pem','leaf.csr'])
        run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(root/'ca.key'),'-out',str(ca),'-days','2','-subj','/CN=Sorna disposable validation CA','-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign'])
        run(['openssl','req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',str(key),'-out',str(csr),'-subj','/CN=sorna-validation.invalid'])
        extensions=root/'extensions.cnf'
        extensions.write_text('subjectAltName=DNS:sorna-validation.invalid\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\n')
        run(['openssl','x509','-req','-in',str(csr),'-CA',str(ca),'-CAkey',str(root/'ca.key'),'-CAcreateserial','-out',str(leaf),'-days','2','-extfile',str(extensions)])
        trust=pathlib.Path('/usr/local/share/ca-certificates/sorna-disposable-validation.crt')
        if trust.is_symlink():raise ValueError('Unsafe validation trust file')
        if trust.exists():
            subject=run(['openssl','x509','-in',str(trust),'-noout','-subject','-nameopt','RFC2253']).stdout.decode().strip()
            if subject!='subject=CN=Sorna disposable validation CA':raise ValueError('Existing trust file is not owned by this validation')
        pending=trust.with_suffix('.crt.next')
        with pending.open('x') as handle:
            handle.write(ca.read_text())
        pending.chmod(0o644);pending.replace(trust)
        run(['update-ca-certificates'])
        run(['openssl','verify','-verify_hostname','sorna-validation.invalid',str(leaf)])
        print(json.dumps({'domain':'sorna-validation.invalid','fullchain':leaf.read_text()+ca.read_text(),'privateKey':key.read_text()}))

if __name__ == '__main__':
    main()
