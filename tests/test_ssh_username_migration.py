import contextlib
import copy
import pathlib
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
import control_plane as p

class SshUsernameMigration(unittest.TestCase):
    @contextlib.contextmanager
    def fixture(self):
        client={'id':'cli-0123456789abcdef','name':'test','status':'ACTIVE','protocolIds':['ssh-direct'],'protocols':['ssh-direct'],'sshUsername':'svold','sshPassword':'Existing-password-123','sshCreationOperation':'a'*32}
        with tempfile.TemporaryDirectory() as directory,contextlib.ExitStack() as stack:
            stack.enter_context(patch.object(p,'ROOT',pathlib.Path(directory)))
            mocks={}
            for name in ['command','verify_managed_ssh_identity','set_ssh_account_enabled','set_managed_ssh_password','apply_clients','remove_created_ssh_user','remove_retired_ssh_user','audit']:
                mocks[name]=stack.enter_context(patch.object(p,name))
            mocks['availability']=stack.enter_context(patch.object(p.subprocess,'run',return_value=SimpleNamespace(returncode=2)))
            p.save('settings.json',{'selectedProtocolIds':['ssh-direct'],'ports':{'ssh-direct':2222}})
            p.save('clients.json',[client])
            guard={'revision':p.client_revision(client),'operationId':'b'*32}
            yield client,guard,mocks

    def test_replacement_account_is_created_and_old_account_retired_only_on_commit(self):
        with self.fixture() as (old,guard,m):
            result=p.rpc('updateClient',[old['id'],{'sshUsername':'svnew'},guard])
            self.assertTrue(result['success'])
            current=p.load('clients.json')[0]
            self.assertEqual(current['sshUsername'],'svnew')
            self.assertEqual(current['sshPassword'],old['sshPassword'])
            self.assertEqual(current['sshCreationOperation'],guard['operationId'])
            m['command'].assert_called_once_with(['useradd','-M','-s','/usr/sbin/nologin','-G','sorna-vpn','-c','sorna-operation-'+guard['operationId'],'svnew'])
            m['set_ssh_account_enabled'].assert_any_call('svold',False,old)
            self.assertEqual(m['set_managed_ssh_password'].call_args.args[0]['sshUsername'],'svnew')
            m['remove_retired_ssh_user'].assert_not_called()
            records=p.load('client-changes.json')[old['id']]
            self.assertEqual(records['addedSshClient']['sshUsername'],'svnew')
            self.assertEqual(records['removedSshClient']['sshUsername'],'svold')
            p.client_change_operation(old['id'],guard['operationId'])
            self.assertEqual(m['remove_retired_ssh_user'].call_args.args[0]['sshUsername'],'svold')

    def test_cluster_restore_restores_old_identity_and_removes_replacement(self):
        with self.fixture() as (old,guard,m):
            p.rpc('updateClient',[old['id'],{'sshUsername':'svnew','sshPassword':'Changed-password-456'},guard])
            p.client_change_operation(old['id'],guard['operationId'],True)
            restored=p.load('clients.json')[0]
            for key in ['sshUsername','sshPassword','sshCreationOperation']:
                self.assertEqual(restored[key],old[key])
            self.assertEqual(m['remove_created_ssh_user'].call_args.args[0]['sshUsername'],'svnew')
            m['remove_retired_ssh_user'].assert_not_called()

    def test_apply_failure_restores_original_and_cleans_new_user(self):
        with self.fixture() as (old,guard,m):
            m['apply_clients'].side_effect=[ValueError('Injected apply failure'),None]
            with self.assertRaisesRegex(ValueError,'Injected apply failure'):
                p.rpc('updateClient',[old['id'],{'sshUsername':'svnew'},guard])
            self.assertEqual(p.load('clients.json'),[old])
            self.assertEqual(m['remove_created_ssh_user'].call_args.args[0]['sshUsername'],'svnew')

    def test_collision_invalid_name_and_missing_guard_do_not_modify_accounts(self):
        for username,guarded,available in [('root',True,2),('svnew',False,2),('svnew',True,0)]:
            with self.subTest(username=username,guarded=guarded,available=available),self.fixture() as (old,guard,m):
                m['availability'].return_value=SimpleNamespace(returncode=available)
                args=[old['id'],{'sshUsername':username}]+([guard] if guarded else [])
                with self.assertRaises(ValueError):p.rpc('updateClient',args)
                self.assertEqual(p.load('clients.json'),[old])
                m['command'].assert_not_called();m['set_ssh_account_enabled'].assert_not_called()

if __name__=='__main__':unittest.main()
