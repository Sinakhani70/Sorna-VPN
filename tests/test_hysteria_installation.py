import base64,gzip,hashlib,json,pathlib,sys,tempfile,unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
import provision

class HysteriaInstallerHealth(unittest.TestCase):
    def test_service_failure_restores_previous_configuration_and_disabled_state(self):
        for mode in ['fresh','enabled','disabled']:
            with self.subTest(mode=mode),tempfile.TemporaryDirectory() as tmp,patch.object(provision,'ROOT',pathlib.Path(tmp)),patch.object(provision,'unit',side_effect=RuntimeError('Service failed')),patch.object(provision,'run') as run:
                target=provision.ROOT/'hysteria.json';original=b'{"auth":{"type":"command","command":"/usr/bin/false"},"listen":":18447"}'
                if mode!='fresh':target.write_bytes(original)
                (provision.ROOT/'settings.json').write_text(json.dumps({'disabledProtocolIds':['hysteria2'] if mode=='disabled' else []}))
                with self.assertRaisesRegex(RuntimeError,'Service failed'):provision.configure_hysteria({'webPanel':{'domain':'vpn.example.org'},'ports':{'hysteria2':18447}})
                if mode=='fresh':self.assertFalse(target.exists());run.assert_called_once_with(['systemctl','disable','--now','sorna-hysteria'])
                else:
                    self.assertEqual(target.read_bytes(),original)
                    run.assert_any_call(['systemctl','disable','--now','sorna-hysteria'] if mode=='disabled' else ['systemctl','restart','sorna-hysteria'])
                self.assertFalse(list(provision.ROOT.glob('hysteria-restore-*.json')))

    def test_pending_hysteria_changes_recover_before_reinstallation(self):
        for marker in ['hysteria-account-change.json','hysteria-service-change.json']:
            with self.subTest(marker=marker),tempfile.TemporaryDirectory() as tmp,patch.object(provision,'ROOT',pathlib.Path(tmp)),patch.object(provision,'write') as write,patch.object(provision,'run') as run:
                (pathlib.Path(tmp)/marker).write_text('{}')
                provision.recover_pending_installation_state('current-control-plane')
                write.assert_called_once_with('/usr/local/lib/sorna/control_plane.py','current-control-plane',0o700)
                run.assert_called_once_with(['python3','/usr/local/lib/sorna/control_plane.py','recover-wireguard'])
                run.side_effect=RuntimeError('Recovery failed')
                with self.assertRaisesRegex(RuntimeError,'Recovery failed'):provision.recover_pending_installation_state('current-control-plane')

    def test_clean_install_does_not_invoke_recovery(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(provision,'ROOT',pathlib.Path(tmp)),patch.object(provision,'write') as write,patch.object(provision,'run') as run:
            provision.recover_pending_installation_state('current-control-plane')
            write.assert_not_called();run.assert_not_called()

    def test_bundled_artifact_uses_architecture_and_checksum_without_download(self):
        binary=b'verified-test-fixture'
        with patch.object(provision.platform,'machine',return_value='x86_64'),patch.dict(provision.HYSTERIA_SHA256,{'x86_64':hashlib.sha256(binary).hexdigest()}),patch.object(provision,'download') as download:
            self.assertEqual(provision.hysteria_artifact({'x86_64':base64.b64encode(binary).decode()}),binary)
            compressed={'encoding':'gzip-base64','data':base64.b64encode(gzip.compress(binary)).decode()}
            self.assertEqual(provision.hysteria_artifact({'x86_64':compressed}),binary)
            download.assert_not_called()
            with self.assertRaises(ValueError):
                provision.hysteria_artifact({'x86_64':{'encoding':'unknown','data':'test'}})
            with self.assertRaisesRegex(RuntimeError,'SHA256'):
                provision.hysteria_artifact({'x86_64':base64.b64encode(b'corrupt').decode()})
            download.assert_not_called()
    def test_service_configuration_preserves_stats_key_and_filters_inactive_accounts(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(provision,'ROOT',pathlib.Path(tmp)),patch.object(provision,'unit') as unit:
            (pathlib.Path(tmp)/'clients.json').write_text(json.dumps([{'id':'active','status':'ACTIVE','protocolIds':['hysteria2'],'trojanPassword':'secret'},{'id':'disabled','status':'SUSPENDED','protocolIds':['hysteria2'],'trojanPassword':'other'}]))
            draft={'webPanel':{'domain':'vpn.example.org'},'ports':{'hysteria2':18447}}
            provision.configure_hysteria(draft)
            first=json.loads((pathlib.Path(tmp)/'hysteria.json').read_text())
            provision.configure_hysteria(draft)
            self.assertEqual(first,json.loads((pathlib.Path(tmp)/'hysteria.json').read_text()))
            self.assertEqual(first['auth']['userpass'],{'active':'secret'})
            self.assertEqual(first['trafficStats']['listen'],'127.0.0.1:8093')
            self.assertEqual(unit.call_args.args[0],'sorna-hysteria')
    def test_checksum_failure_stops_before_installing_binary(self):
        with patch.object(provision.platform,'machine',return_value='x86_64'),patch.object(provision,'download',return_value=b'invalid') as download,patch.object(provision,'run') as run:
            with self.assertRaisesRegex(RuntimeError,'SHA256'):provision.fetch_hysteria()
            run.assert_not_called()
            self.assertIn('/app/v2.13.0/hysteria-linux-amd64',download.call_args.args[0])
