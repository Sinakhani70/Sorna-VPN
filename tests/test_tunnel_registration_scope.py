"""Execute the installer's embedded registry program against disposable state."""
import contextlib,importlib.util,io,json,pathlib,re,sys,tempfile,unittest
from unittest.mock import patch

root=pathlib.Path(__file__).parents[1]
source=re.search(r'const registry=`(.*?)`;', (root/'desktop/tunnel-registration.cjs').read_text(),re.S).group(1)
spec=importlib.util.spec_from_file_location('registration_scope_plane',root/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class TunnelRegistrationScope(unittest.TestCase):
    def setUp(self):
        temporary=tempfile.TemporaryDirectory();self.addCleanup(temporary.cleanup)
        change=patch.object(p,'ROOT',pathlib.Path(temporary.name));change.start();self.addCleanup(change.stop)
        self.definition={'id':'bridge','managedInstanceId':'first','entryServerId':'entry','exitServerId':'exit','ports':{'wireguard':51821}}
        p.save('inventory-tunnels.json',[]);p.save('tunnel-hosts.json',{})
    def execute(self,operation,definition=None,previous=None,previous_ingress=None):
        payload={'operation':operation,'definition':definition or self.definition,'previous':previous,'hosts':{},'previousHosts':{}}
        if previous_ingress is not None:payload['previousIngress']=previous_ingress
        with patch.dict(sys.modules,{'control_plane':p}),patch.object(sys,'stdin',io.StringIO(json.dumps(payload))),patch.object(p,'locked_state',contextlib.nullcontext),contextlib.redirect_stdout(io.StringIO()) as output:
            exec(compile(source,'installer-tunnel-registry','exec'),{})
        return json.loads(output.getvalue())

    def ingress_fixture(self):
        self.definition={**self.definition,'clientIngressHost':'192.0.2.1'}
        p.save('settings.json',{'nodeId':'exit','selectedProtocolIds':['wireguard'],'ports':{'wireguard':51821},'dns':{'preset':'system'}})
        return self.execute('read')['previousIngress']

    def test_registration_and_restore_include_ingress_and_preserve_other_settings(self):
        old=self.ingress_fixture()
        self.assertEqual(old,{'present':False,'value':None})
        self.execute('write',previous_ingress=old)
        settings=p.load('settings.json');self.assertEqual(settings['clientIngressHost'],'192.0.2.1')
        settings['dns']={'preset':'custom'};p.save('settings.json',settings)
        self.execute('restore',previous_ingress=old)
        self.assertNotIn('clientIngressHost',p.load('settings.json'))
        self.assertEqual(p.load('settings.json')['dns'],{'preset':'custom'})
        self.assertEqual(p.load('inventory-tunnels.json'),[])

    def test_newer_ingress_change_is_never_overwritten_by_restore(self):
        old=self.ingress_fixture();self.execute('write',previous_ingress=old)
        settings=p.load('settings.json');settings['clientIngressHost']='192.0.2.99';p.save('settings.json',settings)
        with self.assertRaisesRegex(ValueError,'Newer client ingress'):self.execute('restore',previous_ingress=old)
        self.assertEqual(p.load('settings.json')['clientIngressHost'],'192.0.2.99')
        self.assertEqual(p.load('inventory-tunnels.json'),[self.definition])

    def test_interrupted_three_file_commit_recovers_original_ingress_and_registry(self):
        old=self.ingress_fixture();before=p.load('settings.json');save=p.save
        def interrupted(name,value):
            save(name,value)
            if name=='settings.json':raise RuntimeError('Process lost after settings write')
        with patch.object(p,'save',side_effect=interrupted):
            with self.assertRaises(RuntimeError):self.execute('write',previous_ingress=old)
        self.assertTrue((p.ROOT/'tunnel-registration-files.json').exists())
        self.execute('read')
        self.assertEqual(p.load('settings.json'),before)
        self.assertEqual(p.load('inventory-tunnels.json'),[])
        self.assertFalse((p.ROOT/'tunnel-registration-files.json').exists())

    def test_incomplete_forwarding_is_rejected_before_registry_write(self):
        self.ingress_fixture();settings=p.load('settings.json')
        settings['selectedProtocolIds'].append('ssh-direct');settings['ports']['ssh-direct']=2222;p.save('settings.json',settings)
        with self.assertRaisesRegex(ValueError,'every selected protocol'):self.execute('read')
        self.assertEqual(p.load('inventory-tunnels.json'),[])
    def test_new_instance_is_saved_and_same_definition_is_idempotent(self):
        self.assertTrue(self.execute('write')['success'])
        self.assertTrue(self.execute('write',previous=self.definition)['success'])
        self.assertEqual(p.load('inventory-tunnels.json'),[self.definition])
        self.assertFalse((p.ROOT/'tunnel-registration-files.json').exists())
    def test_active_and_deleted_owners_block_new_record_without_state_change(self):
        other={**self.definition,'id':'other'}
        for deleted in [False,True]:
            rows=[] if deleted else [other]
            p.save('inventory-tunnels.json',rows);p.save('deleted-tunnels.json',{'other':other} if deleted else {})
            with self.assertRaisesRegex(ValueError,'reserved'):self.execute('write')
            self.assertEqual(p.load('inventory-tunnels.json'),rows)
            self.assertFalse((p.ROOT/'tunnel-registration-files.json').exists())
    def test_read_and_write_cannot_migrate_existing_scope(self):
        p.save('inventory-tunnels.json',[self.definition])
        for instance in [None,'second']:
            changed={**self.definition,'managedInstanceId':instance}
            with self.assertRaisesRegex(ValueError,'topology'):self.execute('read',changed)
            with self.assertRaisesRegex(ValueError,'cannot change'):self.execute('write',changed,self.definition)
        self.assertEqual(p.load('inventory-tunnels.json'),[self.definition])
    def test_legacy_definition_remains_compatible(self):
        legacy={key:value for key,value in self.definition.items() if key!='managedInstanceId'}
        self.assertTrue(self.execute('write',legacy)['success'])
        self.assertEqual(self.execute('read',legacy)['previous'],legacy)

if __name__=='__main__':unittest.main()
