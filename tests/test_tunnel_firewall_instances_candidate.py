"""Current firewall source tests; installed package evidence is separate."""
import importlib.util,json,pathlib,tempfile,unittest,os
from unittest.mock import patch
candidate=pathlib.Path(__file__).parents[1]/'remote/tunnel_firewall.py'
spec=importlib.util.spec_from_file_location('candidate_instance_firewall',candidate)
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class InstanceFirewallTests(unittest.TestCase):
    @unittest.skipIf(os.name=='nt','POSIX directory modes required')
    def test_boot_hook_does_not_chmod_secure_shared_parent(self):
        p.apply([self.rule],'first')
        shared=p.scope('first')[0].parent
        chmod=pathlib.Path.chmod
        def guarded(path,mode,*args,**kwargs):
            if path==shared:raise OSError('Read-only shared parent')
            return chmod(path,mode,*args,**kwargs)
        with patch.object(pathlib.Path,'chmod',guarded):p.apply([self.rule],'first')
        self.assertTrue(p.exists(self.rule,'first'))

    def setUp(self):
        temporary=tempfile.TemporaryDirectory();self.addCleanup(temporary.cleanup)
        self.root=pathlib.Path(temporary.name);self.rules=set();self.fail_insert=False
        root_patch=patch.object(p,'ROOT',self.root/'tunnel');root_patch.start();self.addCleanup(root_patch.stop)
        execute_patch=patch.object(p,'execute',side_effect=self.execute);execute_patch.start();self.addCleanup(execute_patch.stop)
        self.rule={'family':4,'protocol':'udp','port':51820,'source':''}
    def execute(self,args):
        action=args[3];key=tuple(args[:3]+args[4:])
        if action=='-C':return 0 if key in self.rules else 1
        if action=='-I':
            if self.fail_insert:return 2
            self.rules.add(key);return 0
        if action=='-D':self.rules.remove(key);return 0
        raise AssertionError('Unexpected firewall action')
    def test_removing_one_instance_preserves_other_instance_and_legacy_rules(self):
        for identifier in [None,'first','second']:p.apply([self.rule],identifier)
        self.assertEqual(len(self.rules),3)
        p.apply([],'first')
        self.assertEqual(len(self.rules),2)
        self.assertTrue(p.exists(self.rule,'second'));self.assertTrue(p.exists(self.rule))
        self.assertFalse(p.exists(self.rule,'first'))
        for identifier in [None,'second']:
            root,_=p.scope(identifier)
            self.assertEqual(json.loads((root/'firewall-state.json').read_text()),[self.rule])
    def test_failed_new_instance_cannot_remove_other_instance_rules(self):
        p.apply([self.rule],'first');before=set(self.rules)
        self.fail_insert=True
        with self.assertRaises(ValueError):p.apply([self.rule],'second')
        self.assertEqual(self.rules,before)
        self.assertFalse((p.scope('second')[0]/'firewall-state.json').exists())
    def test_failed_state_commit_restores_owned_rules_without_touching_other_instance(self):
        p.apply([self.rule],'first');p.apply([self.rule],'second');before=set(self.rules)
        with patch.object(p.os,'replace',side_effect=OSError('Disk failure')):
            with self.assertRaises(OSError):p.apply([],'first')
        self.assertEqual(self.rules,before)
        self.assertFalse(list(p.scope('first')[0].glob('*.tmp')))
    def test_invalid_identifier_never_opens_firewall_or_creates_directories(self):
        for identifier in ['../other','/etc','A','a b','a;reboot','a'*49,{},False]:
            with self.subTest(identifier=identifier),patch.object(p,'execute') as execute:
                with self.assertRaises(ValueError):p.apply([self.rule],identifier)
                execute.assert_not_called()
        self.assertEqual(list(self.root.iterdir()),[])

    def test_same_instance_is_excluded_but_other_instance_has_independent_lock(self):
        first,_=p.scope('first');second,_=p.scope('second')
        first.mkdir(parents=True);second.mkdir(parents=True)
        with p.firewall_lock(first):
            with self.assertRaisesRegex(ValueError,'Another firewall operation'):
                with p.firewall_lock(first,timeout=0):self.fail('Same instance lock was acquired')
            with p.firewall_lock(second,timeout=0):pass
        with p.firewall_lock(first,timeout=0):pass

    def test_failed_operation_releases_instance_lock(self):
        first,_=p.scope('first');first.mkdir(parents=True)
        with self.assertRaises(RuntimeError):
            with p.firewall_lock(first):raise RuntimeError('Interrupted operation')
        with p.firewall_lock(first,timeout=0):pass

if __name__=='__main__':unittest.main()
