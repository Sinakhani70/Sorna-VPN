import importlib.util,json,pathlib,tempfile,unittest,itertools,contextlib,types,subprocess,sys
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('agent_deployment',pathlib.Path(__file__).parents[1]/'scripts/control-plane-deployment.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class DeploymentJournalTests(unittest.TestCase):
    def test_complete_upload_is_processed_while_stdin_remains_open(self):
        runner="import importlib.util,contextlib;spec=importlib.util.spec_from_file_location('deploy',%r);p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);p.exclusive_access=contextlib.nullcontext;p.deploy=lambda values:{'received':sorted(values)};p.main()" % str(pathlib.Path(p.__file__).resolve())
        child=subprocess.Popen([sys.executable,'-c',runner],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        try:
            child.stdin.write(json.dumps({'control_plane.py':'test source'})+'\n');child.stdin.flush()
            child.wait(timeout=10)
            self.assertEqual(child.returncode,0,child.stderr.read())
            self.assertEqual(json.loads(child.stdout.read()),{'received':['control_plane.py']})
        finally:
            if child.poll() is None:child.kill();child.wait(timeout=10)
            child.stdin.close();child.stdout.close();child.stderr.close()
    def setUp(self):
        temporary=tempfile.TemporaryDirectory();self.addCleanup(temporary.cleanup)
        root=pathlib.Path(temporary.name);code=root/'code';state=root/'state';code.mkdir();state.mkdir()
        for name,value in [('CODE',code),('STATE',state)]:
            change=patch.object(p,name,value);change.start();self.addCleanup(change.stop)
        (state/'settings.json').write_text('{}')
        self.old={name:b"VERSION='old'\n" for name in p.MODULES}
        self.new={name:b"VERSION='new'\n" for name in p.MODULES}
        for name,value in self.old.items():(code/name).write_bytes(value)
        self.journal=state/'control-plane-deploy-pending.json'
    def test_success_commits_every_module_and_removes_journal(self):
        observed=[]
        self.assertTrue(p.deploy(self.new,lambda:observed.append(p.read_current()))['healthy'])
        self.assertEqual(observed,[self.new]);self.assertFalse(self.journal.exists())
    def test_health_failure_restores_previous_sources_and_checks_old_health(self):
        observed=[]
        def health():
            observed.append(p.read_current())
            if observed[-1]==self.new:raise RuntimeError('New agent failed')
        with self.assertRaisesRegex(RuntimeError,'previous version restored'):p.deploy(self.new,health)
        self.assertEqual(observed,[self.new,self.old]);self.assertEqual(p.read_current(),self.old)
        self.assertFalse(self.journal.exists())
    def test_process_death_between_modules_is_recovered_by_next_execution(self):
        original=p.atomic_write;written=[]
        def interrupted(path,data,mode):
            original(path,data,mode)
            if path.parent==p.CODE:
                written.append(path.name)
                if len(written)==2:raise SystemExit('Killed process')
        with patch.object(p,'atomic_write',interrupted),self.assertRaises(SystemExit):p.deploy(self.new,lambda:None)
        self.assertTrue(self.journal.exists());self.assertNotEqual(p.read_current(),self.old)
        observed=[];self.assertTrue(p.recover(lambda:observed.append(p.read_current())))
        self.assertEqual(observed,[self.old]);self.assertFalse(self.journal.exists())
    def test_failed_recovery_retains_journal_for_retry(self):
        with self.assertRaisesRegex(RuntimeError,'journal retained'):p.deploy(self.new,lambda:(_ for _ in ()).throw(RuntimeError('Agent unavailable')))
        self.assertTrue(self.journal.exists());self.assertEqual(p.read_current(),self.old)
        self.assertTrue(p.recover(lambda:None));self.assertFalse(self.journal.exists())
    def test_unrelated_newer_source_is_never_overwritten_during_recovery(self):
        record={'version':1,'old':p.encode(self.old),'new':p.encode(self.new)}
        self.journal.write_text(json.dumps(record))
        name=sorted(p.MODULES)[0];(p.CODE/name).write_bytes(b"VERSION='unrelated'\n")
        before={name:(p.CODE/name).read_bytes() for name in p.MODULES}
        with self.assertRaisesRegex(ValueError,'Newer source'):p.recover(lambda:self.fail('Health must not run'))
        self.assertEqual({name:(p.CODE/name).read_bytes() for name in p.MODULES},before)
        self.assertTrue(self.journal.exists())
    def test_invalid_source_or_journal_has_no_module_side_effects(self):
        with self.assertRaises(ValueError):p.deploy({'../outside':b'x=1'},lambda:None)
        self.journal.write_text('{"version":1,"old":{},"new":{}}')
        with self.assertRaises(ValueError):p.recover(lambda:None)
        self.assertEqual(p.read_current(),self.old)

    def test_health_wait_allows_slow_service_startup(self):
        responses=[ConnectionRefusedError() for _ in range(25)]+[contextlib.nullcontext(types.SimpleNamespace(status=200))]
        with patch.object(p.subprocess,'run'),patch.object(p.time,'sleep'),patch.object(p.time,'monotonic',side_effect=itertools.count()),patch.object(p.urllib.request,'urlopen',side_effect=responses) as request:
            p.activate_agent()
        self.assertEqual(request.call_count,26)

    def test_health_wait_remains_bounded_and_reports_error_type(self):
        with patch.object(p.subprocess,'run'),patch.object(p.time,'sleep'),patch.object(p.time,'monotonic',side_effect=itertools.count(0,30)),patch.object(p.urllib.request,'urlopen',side_effect=ConnectionRefusedError()) as request:
            with self.assertRaisesRegex(RuntimeError,'ConnectionRefusedError'):p.activate_agent()
        self.assertEqual(request.call_count,1)

if __name__=='__main__':unittest.main()
