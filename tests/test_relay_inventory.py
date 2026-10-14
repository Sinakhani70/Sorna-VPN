import importlib.util
import pathlib
import unittest
from types import SimpleNamespace
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('relay_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
plane=importlib.util.module_from_spec(spec)
spec.loader.exec_module(plane)

class RelayInventoryTests(unittest.TestCase):
    def test_relay_does_not_require_web_or_vpn_services(self):
        with patch.object(plane.subprocess,'run',return_value=SimpleNamespace(returncode=0)) as run:
            self.assertEqual(plane.service_health({'relayOnly':True}),{'sorna-tunnel':True})
        self.assertEqual(run.call_count,1)
        self.assertEqual(run.call_args.args[0],['systemctl','is-active','--quiet','sorna-tunnel'])

    def test_stopped_relay_is_reported_down(self):
        with patch.object(plane.subprocess,'run',return_value=SimpleNamespace(returncode=3)):
            self.assertEqual(plane.service_health({'relayOnly':True}),{'sorna-tunnel':False})

    def test_normal_node_retains_existing_service_requirements(self):
        with patch.object(plane.subprocess,'run',return_value=SimpleNamespace(returncode=0)):
            checks=plane.service_health({'selectedProtocolIds':['ssh-tls']})
        self.assertIn('nginx',checks)
        self.assertIn('sorna-agent',checks)
        self.assertIn('sorna-stunnel',checks)
        self.assertNotIn('sorna-tunnel',checks)

if __name__=='__main__':unittest.main()
