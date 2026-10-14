import importlib.util
import pathlib
import subprocess
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location('identity_control_plane', pathlib.Path(__file__).parents[1] / 'remote' / 'control_plane.py')
plane = importlib.util.module_from_spec(spec)
spec.loader.exec_module(plane)


class SshIdentityTests(unittest.TestCase):
    def setUp(self):
        self.client = {'sshUsername': 'sv_custom', 'sshCreationOperation': 'a' * 32, 'status': 'ACTIVE'}

    def account(self, marker):
        return subprocess.CompletedProcess([], 0, 'sv_custom:x:1100:1100:' + marker + ':/home/sv_custom:/usr/sbin/nologin\n', '')

    def test_replaced_unix_account_is_not_locked_or_unlocked(self):
        with patch.object(plane.subprocess, 'run', return_value=self.account('foreign-account')), patch.object(plane, 'command') as command:
            for enabled in [False, True]:
                with self.assertRaisesRegex(ValueError, 'ownership does not match'):
                    plane.set_ssh_account_enabled('sv_custom', enabled, self.client)
            command.assert_not_called()

    def test_absent_managed_account_does_not_receive_status_commands(self):
        absent = subprocess.CompletedProcess([], 2, '', '')
        with patch.object(plane.subprocess, 'run', return_value=absent), patch.object(plane, 'command') as command:
            with self.assertRaisesRegex(ValueError, 'account is absent'):
                plane.set_ssh_account_enabled('sv_custom', True, self.client)
            command.assert_not_called()

    def test_mismatched_status_target_fails_before_unix_lookup(self):
        with patch.object(plane.subprocess, 'run') as lookup, patch.object(plane, 'command') as command:
            with self.assertRaisesRegex(ValueError, 'target differs'):
                plane.set_ssh_account_enabled('sv_other', False, self.client)
            lookup.assert_not_called()
            command.assert_not_called()

    def test_password_is_not_changed_on_replaced_unix_account(self):
        client = dict(self.client, sshPassword='fixture-password-valid')
        with patch.object(plane.subprocess, 'run', return_value=self.account('foreign-account')), patch.object(plane, 'command') as command:
            with self.assertRaisesRegex(ValueError, 'ownership does not match'):
                plane.set_managed_ssh_password(client)
            command.assert_not_called()


if __name__ == '__main__':
    unittest.main()
