import importlib.util,pathlib,tempfile,unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('managed_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class ManagedHostnameTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=patch.object(p,'ROOT',pathlib.Path(self.tmp.name));self.root.start()
        self.settings={'nodeId':'de','host':'91.107.186.66','domain':'','selectedProtocolIds':['vless-reality']};p.save('settings.json',self.settings)
        self.params={'serverId':'de','publicIp':self.settings['host'],'challengeType':'HTTP-01','keyType':'ECC-P256','autoRenew':True}
    def tearDown(self):self.root.stop();self.tmp.cleanup()
    def test_reject_mismatched_node_ip_dns_challenge_before_certbot(self):
        for change in [{'serverId':'main'},{'publicIp':'155.103.69.51'},{'challengeType':'DNS-01'}]:
            with self.subTest(change=change),patch.object(p,'command') as command:
                with self.assertRaises(ValueError):p.provision_managed_domain(p,dict(self.params,**change))
                command.assert_not_called()
    def test_certificate_failure_preserves_installed_settings(self):
        with patch.object(p,'certificate_dns',return_value='verified'),patch.object(p,'managed_domain_result',return_value=None),patch.object(p,'command',side_effect=ValueError('ACME validation failed')):
            with self.assertRaises(ValueError):p.provision_managed_domain(p,self.params)
        self.assertEqual(p.load('settings.json'),self.settings)
    def test_verified_certificate_is_saved_only_after_installation(self):
        observed=[]
        def installed(*args):observed.append(p.load('settings.json')['domain'])
        with patch.object(p,'certificate_dns',return_value='verified'),patch.object(p,'managed_domain_result',return_value=None),patch.object(p,'command') as command,patch.object(p,'finish_certificate_issuance',side_effect=installed):
            p.provision_managed_domain(p,self.params)
        self.assertEqual(observed,['']);self.assertEqual(p.load('settings.json')['domain'],'sorna-91-107-186-66.a-i.sh')
        certbot=next(c.args[0] for c in command.call_args_list if c.args[0][0]=='certbot')
        self.assertIn('--webroot',certbot);self.assertNotIn('--force-renewal',certbot)
    def test_retry_reuses_valid_certificate_without_issuing_again(self):
        p.save('settings.json',dict(self.settings,domain='sorna-91-107-186-66.a-i.sh'))
        domain={'certificateStatus':'Healthy','keyType':'ECC-P256','autoRenew':True}
        with patch.object(p,'certificate_dns',return_value='verified'),patch.object(p,'managed_domain_result',return_value=domain),patch.object(p,'command') as command:
            self.assertEqual(p.provision_managed_domain(p,self.params),domain)
        command.assert_not_called()
    def test_remote_selected_node_uses_only_registered_management_tunnel(self):
        p.save('settings.json',dict(self.settings,nodeId='main'));p.save('inventory-tunnels.json',[{'id':'bridge','entryServerId':'de','exitServerId':'main'}])
        with patch.object(p,'tunnel_peer_call',return_value={'hostname':'de'}) as call:
            self.assertEqual(p.managed_domain_node_operation(p,'de','provision',self.params)['hostname'],'de')
        self.assertEqual(call.call_args.args[0:2],('de','bridge'))
        with self.assertRaises(ValueError):p.managed_domain_node_operation(p,'unknown','read')
    def test_retry_finishes_failed_service_installation_without_new_certificate(self):
        domain='sorna-91-107-186-66.a-i.sh'
        p.save('settings.json',dict(self.settings,domain=domain))
        p.save('managed-domain-pending.json',{'nodeId':'de','domain':domain,'keyType':'ECC-P256','autoRenew':True})
        healthy={'certificateStatus':'Healthy','keyType':'ECC-P256','autoRenew':True}
        with patch.object(p,'certificate_dns',return_value='verified'),patch.object(p,'managed_domain_result',return_value=healthy),patch.object(p,'command') as command,patch.object(p,'finish_certificate_issuance',side_effect=[ValueError('service reload failed'),None]) as finish:
            with self.assertRaises(ValueError):p.provision_managed_domain(p,self.params)
            self.assertTrue((p.ROOT/'managed-domain-pending.json').exists())
            p.provision_managed_domain(p,self.params)
            self.assertEqual(finish.call_count,2);command.assert_not_called()
        self.assertFalse((p.ROOT/'managed-domain-pending.json').exists())
    def test_pending_installation_cannot_switch_domain(self):
        p.save('managed-domain-pending.json',{'nodeId':'de','domain':'other.a-i.sh'})
        with patch.object(p,'certificate_dns',return_value='verified'),patch.object(p,'command') as command:
            with self.assertRaisesRegex(ValueError,'another domain'):p.provision_managed_domain(p,self.params)
        command.assert_not_called()
