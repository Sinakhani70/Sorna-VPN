import importlib.util
import pathlib
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('ssh_options_plane',pathlib.Path(__file__).parents[1]/'remote'/'control_plane.py')
plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)
class SshDaemonOptions(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.folder.name);self.root_patch=patch.object(plane,'ROOT',self.root);self.root_patch.start()
        self.settings={'selectedProtocolIds':['ssh-direct','ssh-tls']};plane.save('settings.json',self.settings)
        for name in ['sshd_config','sshd_tls_config']:(self.root/name).write_text('Port 2222\nAllowGroups sorna-ssh-direct\n',encoding='utf-8')
    def tearDown(self):self.root_patch.stop();self.folder.cleanup()
    def test_banner_applies_to_both_configs_without_starting_inactive_services(self):
        with patch.object(plane.subprocess,'run',return_value=SimpleNamespace(returncode=1)),patch.object(plane,'command') as command,patch.object(plane,'audit'):
            self.assertTrue(plane.apply_ssh_daemon_options({'banner':'Welcome\n','maxSessionsPerUser':0},self.settings,[]))
        for name in ['sshd_config','sshd_tls_config']:self.assertIn('Banner '+str(self.root/'ssh-banner.txt'),(self.root/name).read_text(encoding='utf-8'))
        self.assertFalse(any(call.args[0][0]=='systemctl' for call in command.call_args_list))
        self.assertEqual((self.root/'ssh-banner.txt').read_text(encoding='utf-8'),'Welcome\n')
    def test_invalid_config_restores_previous_files(self):
        before=(self.root/'sshd_config').read_text(encoding='utf-8')
        with patch.object(plane.subprocess,'run',return_value=SimpleNamespace(returncode=1)),patch.object(plane,'command',side_effect=ValueError('invalid config')):
            with self.assertRaises(ValueError):plane.apply_ssh_daemon_options({'banner':'Welcome','maxSessionsPerUser':0},self.settings,[])
        self.assertEqual((self.root/'sshd_config').read_text(encoding='utf-8'),before)
        self.assertFalse((self.root/'ssh-banner.txt').exists())
    def test_terminal_control_characters_rejected_before_mutation(self):
        with patch.object(plane,'command') as command:
            with self.assertRaisesRegex(ValueError,'banner'):plane.apply_ssh_daemon_options({'banner':'bad\x1b[2J','maxSessionsPerUser':0},self.settings,[])
        command.assert_not_called();self.assertFalse((self.root/'ssh-daemon-change.json').exists())
