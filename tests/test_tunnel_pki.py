import importlib.util
import pathlib
import shutil
import subprocess
import tempfile
import unittest

spec=importlib.util.spec_from_file_location('tunnel_pki',pathlib.Path(__file__).parents[1]/'remote/tunnel_pki.py')
pki=importlib.util.module_from_spec(spec);spec.loader.exec_module(pki)
openssl=shutil.which('openssl') or ('C:/Program Files/Git/usr/bin/openssl.exe' if pathlib.Path('C:/Program Files/Git/usr/bin/openssl.exe').exists() else None)

@unittest.skipUnless(openssl,'OpenSSL required for real certificate validation')
class TunnelCertificateTests(unittest.TestCase):
    def test_distinct_credentials_and_real_purpose_and_hostname_verification(self):
        credentials=pki.generate_credentials(openssl)
        self.assertEqual(set(credentials),{'server','client'})
        self.assertNotEqual(credentials['server']['privateKey'],credentials['client']['privateKey'])
        self.assertEqual(credentials['server']['ca'],credentials['client']['ca'])
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);ca=root/'ca.pem';ca.write_text(credentials['server']['ca'])
            server=root/'server.pem';server.write_text(credentials['server']['certificate'])
            client=root/'client.pem';client.write_text(credentials['client']['certificate'])
            def verify(file,purpose,host=None):
                args=[openssl,'verify','-CAfile',str(ca),'-purpose',purpose]
                if host:args+=['-verify_hostname',host]
                return subprocess.run([*args,str(file)],capture_output=True,timeout=30).returncode
            self.assertEqual(verify(server,'sslserver','sorna-relay'),0)
            self.assertEqual(verify(client,'sslclient'),0)
            self.assertNotEqual(verify(server,'sslserver','other-relay'),0)
            self.assertNotEqual(verify(client,'sslserver','sorna-relay'),0)
            self.assertNotEqual(verify(server,'sslclient'),0)
