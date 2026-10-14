import importlib.util,pathlib,tempfile,unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('wg_preflight',pathlib.Path(__file__).parents[1]/'remote/preflight.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class WireguardPreflightTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=pathlib.Path(self.tmp.name)
        self.write('proc/self/status','CapEff:\t0000000000001000\n')
        patched=patch.object(p.platform,'release',return_value='test-kernel');patched.start();self.addCleanup(patched.stop)
    def write(self,name,text):
        file=self.root/name;file.parent.mkdir(parents=True,exist_ok=True);file.write_text(text)
    def test_loaded_module_and_network_capability_are_detected(self):
        (self.root/'sys/module/wireguard').mkdir(parents=True)
        self.assertEqual(p.inspect_wireguard(self.root)['support'],'loaded')
    def test_compressed_module_is_not_claimed_to_be_loaded(self):
        self.write('lib/modules/test-kernel/kernel/net/wireguard/wireguard.ko.zst','fixture')
        result=p.inspect_wireguard(self.root)
        self.assertEqual(result['support'],'module-present');self.assertFalse(result['loadVerified'])
    def test_builtin_support_is_detected(self):
        self.write('lib/modules/test-kernel/modules.builtin','kernel/drivers/net/wireguard/wireguard.ko\n')
        self.assertEqual(p.inspect_wireguard(self.root)['support'],'builtin')
    def test_another_kernel_module_does_not_count(self):
        self.write('lib/modules/another-kernel/kernel/wireguard.ko','fixture')
        with self.assertRaisesRegex(ValueError,'running kernel'):p.inspect_wireguard(self.root)
    def test_root_without_net_admin_is_rejected_even_with_loaded_module(self):
        self.write('proc/self/status','CapEff:\t0000000000000000\n')
        (self.root/'sys/module/wireguard').mkdir(parents=True)
        with self.assertRaisesRegex(ValueError,'CAP_NET_ADMIN'):p.inspect_wireguard(self.root)
    def test_unreadable_capability_is_not_assumed_to_be_available(self):
        self.write('proc/self/status','Name:\tfixture\n')
        with self.assertRaisesRegex(ValueError,'Cannot verify'):p.inspect_wireguard(self.root)
    def test_existing_installation_still_checks_kernel_without_binding_owned_ports(self):
        self.write('etc/os-release','ID=ubuntu\nVERSION_ID="22.04"\n')
        self.write('etc/sorna/settings.json','{"nodeId":"main","ports":{"wireguard":51820},"panelPort":18445}')
        (self.root/'run/systemd/system').mkdir(parents=True)
        (self.root/'sys/module/wireguard').mkdir(parents=True)
        with patch.object(p.platform,'machine',return_value='x86_64'),patch.object(p.os,'geteuid',return_value=0,create=True),patch.object(p,'inspect_ports') as ports:
            result=p.inspect_server(self.root,{'wireguard':51820})
        self.assertTrue(result['installed']);self.assertEqual(result['wireguardKernel']['support'],'loaded');ports.assert_not_called()

if __name__=='__main__':unittest.main()
