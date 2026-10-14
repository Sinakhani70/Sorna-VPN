import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch

BASE=pathlib.Path(__file__).parents[1]
spec=importlib.util.spec_from_file_location('bundle_provision',BASE/'remote/provision.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class RuntimeModuleBundleTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=pathlib.Path(self.temp.name)
        self.destination=self.root/'runtime'
        self.sources={name:(BASE/'remote'/name).read_text(encoding='utf-8') for name in ['tunnel_config.py','tunnel_binary.py','tunnel_pki.py','tunnel_deploy.py','tunnel_firewall.py']}

    def test_fresh_bundle_imports_without_project_modules_on_search_path(self):
        with patch.object(p,'ROOT',self.root/'state'):
            p.install_runtime_modules(self.sources,self.destination)
        for name,source in self.sources.items():
            self.assertEqual((self.destination/name).read_text(),source)

    def test_incomplete_bundle_is_rejected_before_writing(self):
        del self.sources['tunnel_config.py']
        with self.assertRaisesRegex(ValueError,'Complete'):
            p.install_runtime_modules(self.sources,self.destination)
        self.assertFalse(self.destination.exists())

    def test_invalid_last_source_does_not_replace_existing_module(self):
        self.destination.mkdir()
        target=self.destination/'tunnel_config.py'
        target.write_text('previous')
        self.sources['tunnel_firewall.py']='def broken('
        with self.assertRaises(SyntaxError):
            p.install_runtime_modules(self.sources,self.destination)
        self.assertEqual(target.read_text(),'previous')

    def test_import_failure_restores_previous_files_and_removes_new_files(self):
        self.destination.mkdir()
        target=self.destination/'tunnel_config.py'
        target.write_text('previous')
        with patch.object(p,'ROOT',self.root/'state'),patch.object(p,'run',side_effect=RuntimeError('import failed')):
            with self.assertRaisesRegex(RuntimeError,'import failed'):
                p.install_runtime_modules(self.sources,self.destination)
        self.assertEqual(target.read_text(),'previous')
        self.assertEqual(sorted(path.name for path in self.destination.iterdir()),['tunnel_config.py'])

    def test_interrupted_upgrade_recovers_original_state_on_next_attempt(self):
        self.destination.mkdir()
        target=self.destination/'tunnel_config.py'
        target.write_text('previous')
        with patch.object(p,'run',side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):p.install_runtime_modules(self.sources,self.destination)
        self.assertTrue((self.destination/'.runtime-bundle-pending.json').exists())
        self.assertNotEqual(target.read_text(),'previous')
        # A restarted installer must recover before snapshotting another attempt.
        with patch.object(p,'run',side_effect=RuntimeError('second attempt failed')):
            with self.assertRaisesRegex(RuntimeError,'second attempt failed'):
                p.install_runtime_modules(self.sources,self.destination)
        self.assertEqual(target.read_text(),'previous')
        self.assertEqual(sorted(path.name for path in self.destination.iterdir()),['tunnel_config.py'])

    def test_invalid_recovery_journal_blocks_all_rewrites(self):
        self.destination.mkdir()
        target=self.destination/'tunnel_config.py';target.write_text('previous')
        (self.destination/'.runtime-bundle-pending.json').write_text('{"../escape":null}')
        with self.assertRaisesRegex(ValueError,'Invalid runtime recovery bundle'):
            p.install_runtime_modules(self.sources,self.destination)
        self.assertEqual(target.read_text(),'previous')

if __name__=='__main__':unittest.main()
