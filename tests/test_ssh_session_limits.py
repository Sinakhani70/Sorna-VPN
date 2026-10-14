import importlib.util
import pathlib
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('session_limit_plane',pathlib.Path(__file__).parents[1]/'remote'/'control_plane.py')
plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)
class SshSessionLimits(unittest.TestCase):
    def test_excess_connections_closed_per_user_oldest_preserved(self):
        sessions=[{'id':'30','username':'svalice','connectedAt':'2026-10-09T12:00:03+00:00'},{'id':'10','username':'svalice','connectedAt':'2026-10-09T12:00:01+00:00'},{'id':'20','username':'svalice','connectedAt':'2026-10-09T12:00:02+00:00'},{'id':'40','username':'svbob','connectedAt':'2026-10-09T12:00:01+00:00'}]
        settings={'sshMaxSessionsPerUser':2};clients=[{'sshUsername':'svalice'},{'sshUsername':'svbob'}]
        with patch.object(plane,'ssh_inventory',return_value={'activeSessions':sessions}),patch.object(plane,'terminate_ssh_session') as terminate:
            self.assertEqual(plane.enforce_ssh_session_limit(settings,clients),1)
        terminate.assert_called_once_with('30',settings,clients)
    def test_unlimited_does_not_collect_or_terminate_sessions(self):
        with patch.object(plane,'ssh_inventory') as inventory,patch.object(plane,'terminate_ssh_session') as terminate:
            self.assertEqual(plane.enforce_ssh_session_limit({'sshMaxSessionsPerUser':0},[]),0)
        inventory.assert_not_called();terminate.assert_not_called()
    def test_ownership_failure_propagates_without_claiming_enforcement_success(self):
        sessions=[{'id':str(index),'username':'svalice','connectedAt':'2026-10-09T12:00:00+00:00'} for index in [10,20]]
        with patch.object(plane,'ssh_inventory',return_value={'activeSessions':sessions}),patch.object(plane,'terminate_ssh_session',side_effect=ValueError('ownership changed')):
            with self.assertRaisesRegex(ValueError,'ownership'):plane.enforce_ssh_session_limit({'sshMaxSessionsPerUser':1},[])
