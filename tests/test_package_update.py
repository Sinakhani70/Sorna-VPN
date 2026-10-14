import importlib.util
import json
import pathlib
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('package_provision',pathlib.Path(__file__).parents[1]/'remote'/'provision.py')
provision=importlib.util.module_from_spec(spec);spec.loader.exec_module(provision)

class PackageUpdateTests(unittest.TestCase):
    def test_repository_failure_stops_before_upgrade_and_service_install(self):
        with tempfile.TemporaryDirectory() as folder:
            root=pathlib.Path(folder)/'sorna';root.mkdir()
            (root/'installation.json').write_text('{}',encoding='utf-8')
            release=pathlib.Path(folder)/'os-release';release.write_text('ID=ubuntu\nVERSION_ID="24.04"\n',encoding='utf-8')
            systemd=pathlib.Path(folder)/'systemd';systemd.mkdir()
            original=pathlib.Path
            def mapped(value):
                if str(value)=='/etc/os-release':return release
                if str(value)=='/run/systemd/system':return systemd
                return original(value)
            request={'provisionSource':'fixture','controlPlaneSource':'fixture','selectedProtocolIds':['wireguard'],'mainServer':{'ip':'192.0.2.1'},'ports':{'wireguard':51820},'webPanel':{'enableTls':False,'domain':'','port':8443}}
            with patch.object(provision,'WORKSPACE',pathlib.Path(folder)/'workspace'),patch.object(provision.os,'chdir'),patch.object(provision.tempfile,'tempdir',None),patch.object(provision,'ROOT',root),patch.object(provision.os,'geteuid',return_value=0,create=True),patch.object(provision.platform,'machine',return_value='x86_64'),patch.object(provision.pathlib,'Path',side_effect=mapped),patch.object(provision.subprocess,'run',return_value=SimpleNamespace(returncode=100,stdout='',stderr='repository unavailable')) as process,patch.object(provision,'emit') as emit:
                with self.assertRaisesRegex(RuntimeError,'apt-get failed with exit code 100'):provision.main(request)
            self.assertEqual(process.call_count,1)
            self.assertIn('--error-on=any',process.call_args.args[0])
            self.assertEqual(process.call_args.args[0][-1],'update')
            self.assertFalse(any(call.args[:3]==('update','Update Ubuntu package index','completed') for call in emit.call_args_list))
            self.assertEqual(json.loads((root/'installation.json').read_text(encoding='utf-8'))['state'],'running')
            self.assertFalse((root/'settings.json').exists())

