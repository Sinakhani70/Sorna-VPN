import importlib.util
import pathlib
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('dns_provision',pathlib.Path(__file__).parents[1]/'remote'/'provision.py')
provision=importlib.util.module_from_spec(spec);spec.loader.exec_module(provision)
class DnsRollback(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.folder.name)
        self.root_patch=patch.object(provision,'ROOT',self.root);self.root_patch.start()
        self.resolver=self.root/'resolver.conf';self.unit=self.root/'proxy.service';self.binary=self.root/'dnsproxy'
        self.resolver.write_text('old resolver',encoding='utf-8');self.unit.write_text('old unit',encoding='utf-8')
        original=pathlib.Path
        def mapped(value):
            if str(value)=='/etc/systemd/resolved.conf.d/90-sorna.conf':return self.resolver
            if str(value)=='/etc/systemd/system/sorna-dnsproxy.service':return self.unit
            if str(value)=='/usr/local/bin/sorna-dnsproxy':return self.binary
            return original(value)
        self.paths=patch.object(provision.pathlib,'Path',side_effect=mapped);self.paths.start()
        self.write=patch.object(provision,'write',side_effect=lambda file,text,mode:file.write_text(text,encoding='utf-8'));self.write.start()
        self.proc=patch.object(provision.subprocess,'run',side_effect=lambda args,**kwargs:SimpleNamespace(returncode=1,stdout='disabled\n'));self.proc.start()
    def tearDown(self):
        self.proc.stop();self.write.stop();self.paths.stop();self.root_patch.stop();self.folder.cleanup()
    def test_failed_persistence_restores_files_and_keeps_inactive_proxy_stopped(self):
        def change(request):self.resolver.write_text('new resolver',encoding='utf-8')
        with patch.object(provision,'dns_impl',side_effect=change),patch.object(provision,'run') as run:
            with self.assertRaisesRegex(ValueError,'save failed'):provision.dns({'dns':{'preset':'system'}},commit=lambda:(_ for _ in ()).throw(ValueError('save failed')))
        self.assertEqual(self.resolver.read_text(encoding='utf-8'),'old resolver')
        calls=[call.args[0] for call in run.call_args_list]
        self.assertIn(['systemctl','stop','sorna-dnsproxy'],calls)
        self.assertNotIn(['systemctl','restart','sorna-dnsproxy'],calls)
    def test_rollback_failure_is_reported_as_incomplete(self):
        with patch.object(provision,'dns_impl',side_effect=ValueError('apply failed')),patch.object(provision,'run',side_effect=RuntimeError('systemd failed')):
            with self.assertRaisesRegex(RuntimeError,'rollback incomplete'):provision.dns({'dns':{'preset':'system'}})

    def test_interrupted_prepared_change_restores_configuration(self):
        provision.save_dns_transaction({'phase':'prepared','files':['old resolver','old unit'],'enabled':'disabled','active':False,'settingsTracked':False})
        self.resolver.write_text('partial change',encoding='utf-8')
        with patch.object(provision,'run'):self.assertTrue(provision.recover_dns_transaction())
        self.assertEqual(self.resolver.read_text(encoding='utf-8'),'old resolver')
        self.assertFalse((self.root/'dns-change.json').exists())
    def test_committed_change_keeps_new_state_without_restarting_services(self):
        provision.save_dns_transaction({'phase':'committed'})
        self.resolver.write_text('new resolver',encoding='utf-8')
        with patch.object(provision,'run') as run:provision.recover_dns_transaction()
        run.assert_not_called();self.assertEqual(self.resolver.read_text(encoding='utf-8'),'new resolver')
    def test_failed_recovery_retains_durable_record(self):
        provision.save_dns_transaction({'phase':'prepared','files':['old resolver','old unit'],'enabled':'disabled','active':False,'settingsTracked':False})
        with patch.object(provision,'run',side_effect=RuntimeError('down')):
            with self.assertRaisesRegex(RuntimeError,'incomplete'):provision.recover_dns_transaction()
        self.assertTrue((self.root/'dns-change.json').exists())

    def binary_record(self):
        import hashlib
        backup=self.root/('dns-binary-'+'a'*32+'.bak');backup.write_bytes(b'old binary');self.binary.write_bytes(b'new binary')
        record={'phase':'prepared','files':['old resolver','old unit'],'enabled':'disabled','active':False,'settingsTracked':False,'binary':{'backup':backup.name,'oldSha256':hashlib.sha256(b'old binary').hexdigest(),'newSha256':hashlib.sha256(b'new binary').hexdigest(),'mode':0o755}}
        provision.save_dns_transaction(record);return backup
    def test_binary_recovery_restores_previous_content_and_cleans_backup(self):
        backup=self.binary_record()
        with patch.object(provision,'run'):provision.recover_dns_transaction()
        self.assertEqual(self.binary.read_bytes(),b'old binary');self.assertFalse(backup.exists())
    def test_foreign_binary_prevents_recovery_before_service_changes(self):
        backup=self.binary_record();self.binary.write_bytes(b'newer external binary')
        with patch.object(provision,'run') as run:
            with self.assertRaisesRegex(ValueError,'Newer DNS binary'):provision.recover_dns_transaction()
        run.assert_not_called();self.assertEqual(self.binary.read_bytes(),b'newer external binary');self.assertTrue(backup.exists())
    def test_corrupt_backup_prevents_recovery(self):
        backup=self.binary_record();backup.write_bytes(b'corrupt')
        with patch.object(provision,'run') as run:
            with self.assertRaisesRegex(ValueError,'backup identity'):provision.recover_dns_transaction()
        run.assert_not_called();self.assertEqual(self.binary.read_bytes(),b'new binary')

class DnsInputValidation(unittest.TestCase):
    def test_systemd_quote_in_endpoint_rejected_before_mutation(self):
        request=self.custom();request['dohUrl']="https://resolver.example/dns-query?name='broken"
        with patch.object(provision,'dns_impl') as apply,patch.object(provision.subprocess,'run') as run:
            with self.assertRaisesRegex(ValueError,'endpoint'):provision.dns({'dns':request})
        apply.assert_not_called();run.assert_not_called()

    def custom(self,**updates):return dict(preset='custom',primaryDns='1.1.1.1',secondaryDns='',customServers=[],enableDoh=True,enableDot=False,dohUrl='https://resolver.example/dns-query',**updates)
    def test_invalid_endpoint_rejected_before_service_or_file_changes(self):
        request=self.custom();request['dohUrl']='http://resolver.example/dns-query'
        with patch.object(provision,'dns_impl') as apply,patch.object(provision.subprocess,'run') as run:
            with self.assertRaisesRegex(ValueError,'endpoint'):provision.dns({'dns':request})
        apply.assert_not_called();run.assert_not_called()
    def test_custom_dot_optional_port_is_accepted(self):
        request=self.custom();request.update(enableDoh=False,enableDot=True,dotServer='resolver.example:853')
        self.assertEqual(provision.validated_dns_config(request)['dotServer'],'resolver.example:853')
    def test_flag_strings_are_rejected(self):
        request=self.custom();request['enableDoh']='false'
        with self.assertRaisesRegex(ValueError,'flag'):provision.validated_dns_config(request)
    def test_nextdns_encryption_requires_explicit_custom_endpoint(self):
        request=self.custom();request['preset']='nextdns'
        with self.assertRaisesRegex(ValueError,'explicit custom'):provision.validated_dns_config(request)
    def test_plain_nextdns_remains_available(self):
        request=self.custom();request.update(preset='nextdns',enableDoh=False,primaryDns='45.90.28.0',secondaryDns='45.90.30.0')
        self.assertEqual(provision.validated_dns_config(request)['preset'],'nextdns')
