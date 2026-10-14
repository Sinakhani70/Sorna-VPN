import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location('usage_control_plane', pathlib.Path(__file__).parents[1] / 'remote' / 'control_plane.py')
plane = importlib.util.module_from_spec(spec)
spec.loader.exec_module(plane)


class ClientUsageTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.root_patch = patch.object(plane, 'ROOT', pathlib.Path(self.folder.name))
        self.root_patch.start()
        self.client = {'id': 'cli-0123456789abcdef', 'protocolIds': ['vless-reality'], 'status': 'ACTIVE'}
        plane.save('settings.json', {'selectedProtocolIds': ['vless-reality']})

    def tearDown(self):
        self.root_patch.stop()
        self.folder.cleanup()

    def sample(self, counter, epoch='epoch-a', available=None):
        counters = {(self.client['id'], 'xray-uplink'): (epoch, counter)}
        with patch.object(plane, 'traffic_counters', return_value=(counters, {'vless-reality'} if available is None else available)):
            plane.collect_client_usage([self.client])
        return plane.load('client-usage.json')[self.client['id']]

    def test_repeated_samples_do_not_double_count(self):
        self.assertEqual(self.sample(100)['totalBytes'], 100)
        self.assertEqual(self.sample(100)['totalBytes'], 100)
        self.assertEqual(self.sample(160)['totalBytes'], 160)

    def test_new_process_epoch_preserves_total(self):
        self.sample(100)
        self.assertEqual(self.sample(25, 'epoch-b')['totalBytes'], 125)
        self.assertEqual(self.sample(40, 'epoch-b')['totalBytes'], 140)

    def test_counter_reset_in_same_epoch_preserves_total(self):
        self.sample(100)
        self.assertEqual(self.sample(10)['totalBytes'], 110)

    def test_ssh_account_is_not_marked_as_fully_measured(self):
        self.client['protocolIds'].append('ssh-direct')
        measured = self.sample(100)
        self.assertFalse(measured['available'])
        self.assertEqual(measured['totalBytes'], 100)

    def test_collection_does_not_change_account_revision(self):
        plane.save('clients.json', [self.client])
        revision = plane.client_revision(self.client)
        self.sample(100)
        self.assertEqual(plane.client_revision(plane.load('clients.json')[0]), revision)

    def test_quota_suspends_at_exact_byte_threshold(self):
        self.client['trafficLimitGb'] = 1
        plane.save('client-usage.json', {self.client['id']: {'available': True, 'totalBytes': 999999999}})
        self.assertFalse(plane.apply_traffic_quota_state([self.client]))
        plane.save('client-usage.json', {self.client['id']: {'available': True, 'totalBytes': 1000000000}})
        self.assertTrue(plane.apply_traffic_quota_state([self.client]))
        self.assertEqual(self.client['status'], 'SUSPENDED')
        self.assertEqual(self.client['quotaSuspensionReason'], 'quota-exhausted')

    def test_limited_account_suspends_if_accounting_is_incomplete(self):
        self.client['trafficLimitGb'] = 1
        plane.save('client-usage.json', {self.client['id']: {'available': False, 'totalBytes': 100}})
        self.assertTrue(plane.apply_traffic_quota_state([self.client]))
        self.assertEqual(self.client['quotaSuspensionReason'], 'accounting-unavailable')

    def test_unlimited_account_is_not_suspended_by_missing_measurements(self):
        self.client['trafficLimitGb'] = 0
        self.assertFalse(plane.apply_traffic_quota_state([self.client]))
        self.assertEqual(self.client['status'], 'ACTIVE')

    def test_empty_explicit_protocol_selection_never_grants_default_protocols(self):
        with patch.object(plane, 'command') as command:
            with self.assertRaisesRegex(ValueError, 'at least one installed'):
                plane.client_model({'name': 'No access selected', 'protocols': []})
            command.assert_not_called()

    def test_usage_reset_keeps_baselines_and_is_idempotent_for_the_same_operation(self):
        plane.save('clients.json', [self.client])
        baseline = {'xray-uplink': {'epoch': 'epoch-a', 'value': 700}}
        plane.save('client-usage.json', {self.client['id']: {'available': True, 'totalBytes': 700, 'sources': baseline}})
        operation = 'b' * 32
        args = [self.client['id'], plane.client_revision(self.client), operation]
        with patch.object(plane, 'collect_client_usage'):
            self.assertTrue(plane.rpc('resetClientTraffic', args))
            state = plane.load('client-usage.json')
            self.assertEqual(state[self.client['id']]['sources'], baseline)
            self.assertEqual(state[self.client['id']]['totalBytes'], 0)
            state[self.client['id']]['totalBytes'] = 25
            plane.save('client-usage.json', state)
            self.assertTrue(plane.rpc('resetClientTraffic', args))
            self.assertEqual(plane.load('client-usage.json')[self.client['id']]['totalBytes'], 25)

    def test_usage_reset_rejects_a_stale_client_revision(self):
        plane.save('clients.json', [self.client])
        plane.save('client-usage.json', {self.client['id']: {'available': True, 'totalBytes': 700, 'sources': {}}})
        with patch.object(plane, 'collect_client_usage') as collect:
            with self.assertRaisesRegex(ValueError, 'changed before usage reset'):
                plane.rpc('resetClientTraffic', [self.client['id'], 'stale', 'b' * 32])
            collect.assert_not_called()
        self.assertEqual(plane.load('client-usage.json')[self.client['id']]['totalBytes'], 700)

    def test_unsupported_quota_paths_do_not_probe_or_change_services(self):
        with patch.object(plane, 'traffic_counters') as counters:
            with self.assertRaisesRegex(ValueError, 'SSH quota'):
                plane.validated_traffic_limit({'trafficLimitGb': 1}, ['ssh-direct'])
            with self.assertRaisesRegex(ValueError, 'multi-node quota'):
                plane.validated_traffic_limit({'trafficLimitGb': 1, 'assignedServerIds': ['main', 'secondary']}, ['vless-reality'])
            counters.assert_not_called()

    def test_wireguard_rotation_keeps_totals_and_retires_old_key(self):
        self.client.update(protocolIds=['wireguard'], wgPublicKey='old-key')
        with patch.object(plane, 'traffic_counters', return_value=({(self.client['id'], 'wireguard-old-key'): ('interface-a', 300)}, {'wireguard'})):
            plane.collect_client_usage([self.client])
        self.client['wgPublicKey'] = 'new-key'
        with patch.object(plane, 'traffic_counters', return_value=({(self.client['id'], 'wireguard-new-key'): ('interface-a', 50)}, {'wireguard'})):
            plane.collect_client_usage([self.client])
        measured = plane.load('client-usage.json')[self.client['id']]
        self.assertEqual(measured['totalBytes'], 350)
        self.assertNotIn('wireguard-old-key', measured['sources'])


if __name__ == '__main__':
    unittest.main()
