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
    def test_client_specific_session_limit_overrides_global(self):
        sessions=[{'id':'10','username':'svalice','connectedAt':'2026-10-09T12:00:01+00:00'},{'id':'20','username':'svalice','connectedAt':'2026-10-09T12:00:02+00:00'},{'id':'30','username':'svalice','connectedAt':'2026-10-09T12:00:03+00:00'}]
        # Global is unlimited (0), but client has maxSessions=1
        settings={'sshMaxSessionsPerUser':0}
        clients=[{'sshUsername':'svalice','maxSessions':1}]
        with patch.object(plane,'ssh_inventory',return_value={'activeSessions':sessions}),patch.object(plane,'terminate_ssh_session') as terminate:
            self.assertEqual(plane.enforce_ssh_session_limit(settings,clients),2)
            self.assertEqual(terminate.call_count,2)

    def test_validated_traffic_limit_protocol_semantics(self):
        # 1. WireGuard supports maxDevices
        self.assertEqual(plane.validated_traffic_limit({'maxDevices':2},['wireguard']),0)
        # 2. SSH supports maxSessions and maxDevices
        self.assertEqual(plane.validated_traffic_limit({'maxSessions':3,'maxDevices':1},['ssh-direct']),0)
        # 3. Pure Xray UUID protocol cannot enforce hardware device limit
        with self.assertRaisesRegex(ValueError,'Hardware device limits cannot be enforced for Xray UUID'):
            plane.validated_traffic_limit({'maxDevices':2},['vless-reality'])
        # 4. Non-SSH protocol cannot enforce SSH session limits
        with self.assertRaisesRegex(ValueError,'Session limits apply to SSH accounts'):
            plane.validated_traffic_limit({'maxSessions':2},['vless-reality'])
        # 5. Invalid ranges are rejected
        with self.assertRaisesRegex(ValueError,'Invalid maxDevices limit'):
            plane.validated_traffic_limit({'maxDevices':-1},['wireguard'])
        with self.assertRaisesRegex(ValueError,'Invalid maxSessions limit'):
            plane.validated_traffic_limit({'maxSessions':-1},['ssh-direct'])

