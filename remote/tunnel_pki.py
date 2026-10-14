"""Generate a private tunnel CA and distinct TLS server/client credentials.

The CA private key stays in the temporary directory and is never returned.
"""
import os
import pathlib
import subprocess
import tempfile

def generate_credentials(openssl='openssl'):
    def run(args):
        result=subprocess.run([openssl,*args],capture_output=True,text=True,timeout=30)
        if result.returncode:raise ValueError('Tunnel certificate generation or verification failed')
    previous=os.umask(0o077)
    try:
        with tempfile.TemporaryDirectory(prefix='sorna-tunnel-pki-') as temporary:
            root=pathlib.Path(temporary);root.chmod(0o700)
            ca=root/'ca.pem';ca_key=root/'ca.key'
            run(['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',str(ca_key),'-out',str(ca),'-days','365','-subj','/CN=Sorna private tunnel CA','-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign'])
            result={}
            for role,purpose in [('server','serverAuth'),('client','clientAuth')]:
                key=root/(role+'.key');csr=root/(role+'.csr');cert=root/(role+'.pem');extensions=root/(role+'.ext')
                extensions.write_text('basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage='+purpose+'\nsubjectAltName=DNS:sorna-relay\n')
                run(['req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',str(key),'-out',str(csr),'-subj','/CN=sorna-relay'])
                run(['x509','-req','-in',str(csr),'-CA',str(ca),'-CAkey',str(ca_key),'-CAcreateserial','-out',str(cert),'-days','90','-extfile',str(extensions)])
                verify=['verify','-CAfile',str(ca),'-purpose','sslserver' if role=='server' else 'sslclient']
                if role=='server':verify+=['-verify_hostname','sorna-relay']
                run([*verify,str(cert)])
                result[role]={'certificate':cert.read_text(),'privateKey':key.read_text(),'ca':ca.read_text()}
            return result
    finally:os.umask(previous)
