import importlib.util
import json
import pathlib
import subprocess
import tempfile
import unittest
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('route_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)

class RouteWorkerTests(unittest.TestCase):
    def test_native_timeout_releases_state_lock_and_does_not_block_inventory(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            plane.save('settings.json',{'nodeId':'main'})
            with patch.object(plane.subprocess,'run',side_effect=subprocess.TimeoutExpired('worker',15)):
                with self.assertRaisesRegex(ValueError,'other panel operations remain available'):
                    plane.rpc('simulateInstalledRoute',[{'domain':'example.com','port':80,'network':'tcp'}])
            self.assertEqual(plane.rpc('getNodeIdentity',[])['nodeId'],'main')

    def test_worker_runs_outside_lock_and_receives_only_client_identifiers(self):
        held=False
        @contextmanager
        def lock():
            nonlocal held
            held=True
            try:yield
            finally:held=False
        def run(args,**kwargs):
            self.assertFalse(held)
            self.assertEqual(kwargs['timeout'],15)
            self.assertEqual(json.loads(kwargs['input'])['clients'],[{'id':'client'}])
            return SimpleNamespace(returncode=0,stdout='{"action":"BLOCK"}')
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'locked_state',lock),patch.object(plane.subprocess,'run',run):
            plane.save('settings.json',{})
            plane.save('clients.json',[{'id':'client','password':'must-not-be-sent'}])
            self.assertEqual(plane.rpc('simulateInstalledRoute',[{}])['action'],'BLOCK')

if __name__=='__main__':unittest.main()
