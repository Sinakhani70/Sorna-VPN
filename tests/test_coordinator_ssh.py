import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('coordinator_ssh_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)

class CoordinatorSshTests(unittest.TestCase):
    def test_certificate_key_normalization_retains_crypto_fields_only(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(plane,'ROOT',pathlib.Path(folder)):
            (pathlib.Path(folder)/'coordinator_ed25519').write_text('fixture')
            with patch.object(plane,'command',return_value='ssh-ed25519 AAAA certificate-coordinator@host'):
                self.assertEqual(plane.coordinator_key({'nodeId':'main'}),{'nodeId':'main','publicKey':'ssh-ed25519 AAAA'})

    def test_shared_host_pinning_matches_default_and_custom_ssh_ports(self):
        peer={'host':'192.0.2.2','port':22,'hostKey':'ssh-ed25519 AAAA'}
        self.assertEqual(plane.pinned_host_lines(peer),['[192.0.2.2]:22 ssh-ed25519 AAAA','192.0.2.2 ssh-ed25519 AAAA'])
        self.assertEqual(plane.pinned_host_lines({**peer,'port':2222}),['[192.0.2.2]:2222 ssh-ed25519 AAAA'])

    def test_certificate_delegation_retains_method_allowlist(self):
        with patch.object(plane.subprocess,'run') as run:
            with self.assertRaisesRegex(ValueError,'not permitted'):
                plane.coordinator_peer_rpc({},'restartServer',['main'])
            run.assert_not_called()
