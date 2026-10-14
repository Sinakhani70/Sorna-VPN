"""Guard against touching an existing lab or provisioning a busy host."""
import importlib.util
import pathlib
import socket
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('validation_lab', pathlib.Path(__file__).with_name('ubuntu-vm-lab.py'))
lab = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lab)


class ValidationLabGuards(unittest.TestCase):
    def test_existing_guest_prevents_host_package_changes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            disk = root / 'guest.qcow2'
            disk.write_bytes(b'preserve existing installation')
            with patch.object(lab, 'ROOT', root), patch.object(lab.os, 'geteuid', return_value=0, create=True), patch.object(lab, 'run') as run:
                with self.assertRaisesRegex(ValueError, 'Guest disk already exists'):
                    lab.main()
                run.assert_not_called()
                self.assertEqual(disk.read_bytes(), b'preserve existing installation')

    def test_busy_host_port_prevents_dependency_install(self):
        with tempfile.TemporaryDirectory() as folder, socket.socket() as listener:
            listener.bind(('127.0.0.1', 0))
            listener.listen()
            port = listener.getsockname()[1]
            # main imports socket locally; intercept only its fixed SSH bind.
            real_socket = socket.socket
            class BoundSocket(real_socket):
                def bind(self, address):
                    return super().bind(('127.0.0.1', port))
            with patch.object(lab, 'ROOT', pathlib.Path(folder)), patch.object(lab.os, 'geteuid', return_value=0, create=True), patch.object(socket, 'socket', BoundSocket), patch.object(lab, 'run') as run:
                with self.assertRaises(OSError):
                    lab.main()
                run.assert_not_called()


if __name__ == '__main__':
    unittest.main()
