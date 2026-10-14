import contextlib,importlib.util,io,json,pathlib,tempfile,unittest
from types import SimpleNamespace
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('installation_clock',pathlib.Path(__file__).parents[1]/'remote/prepare_installation.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class InstallationClock(unittest.TestCase):
    def execute(self,values,timeout=120):
        output=io.StringIO();calls=[];iterator=iter(values)
        def run(args,**kwargs):
            calls.append(args)
            return SimpleNamespace(stdout=next(iterator) if args[1]=='show' else '',returncode=0)
        with tempfile.TemporaryDirectory() as directory,patch.object(p,'WORKSPACE',pathlib.Path(directory)),patch.object(p.subprocess,'run',side_effect=run),patch.object(p.time,'sleep'),contextlib.redirect_stdout(output):
            p.prepare_clock(timeout)
        return calls,[json.loads(line) for line in output.getvalue().splitlines()]
    def test_synchronized_host_requires_no_package_or_clock_changes(self):
        calls,events=self.execute(['yes'])
        self.assertEqual(len(calls),1);self.assertEqual(events[-1]['status'],'completed')
    def test_existing_ntp_provider_is_enabled_without_installing_packages(self):
        calls,events=self.execute(['no','yes','no','yes'])
        self.assertIn(['timedatectl','set-ntp','true'],calls)
        self.assertFalse(any(args[0]=='apt-get' for args in calls))
        self.assertEqual(events[-1]['status'],'completed')
    def test_missing_provider_installs_timesync_without_removing_packages(self):
        calls,events=self.execute(['no','no','yes'])
        self.assertIn(['apt-get','-y','--no-remove','install','systemd-timesyncd'],calls)
        self.assertEqual(events[-1]['status'],'completed')
    def test_unsynchronized_timeout_reports_failure(self):
        output=io.StringIO()
        def run(args,**kwargs):return SimpleNamespace(stdout='yes' if '--property=CanNTP' in args else 'no',returncode=0)
        with patch.object(p.subprocess,'run',side_effect=run),contextlib.redirect_stdout(output):
            with self.assertRaisesRegex(RuntimeError,'not synchronized'):p.prepare_clock(timeout=0)
        events=[json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(events[-1]['status'],'failed')
        self.assertFalse(any(event['status']=='completed' for event in events))
