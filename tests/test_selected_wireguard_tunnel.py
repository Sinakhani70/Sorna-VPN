import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('selected_wg_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class SelectedWireguardTunnelTests(unittest.TestCase):
    def tunnel(self):
        return {'id':'bridge','status':'healthy','reconnectState':'connected','serviceHealth':{'entry':True,'exit':True},'ports':{'wireguard':51821},'exitServerId':'main'}
    def test_rejects_disconnected_non_wireguard_and_wrong_account_server(self):
        settings={'nodeId':'main'}
        for change in [{'status':'degraded'},{'serviceHealth':{'entry':True,'exit':False}},{'ports':{'vless-reality':28443}},{'exitServerId':'other'}]:
            with self.subTest(change=change),patch.object(p,'cluster_tunnel_inventory',return_value=[{**self.tunnel(),**change}]):
                with self.assertRaises(ValueError):p.validated_wireguard_tunnel('bridge',settings)
        with patch.object(p,'cluster_tunnel_inventory',return_value=[self.tunnel()]):
            self.assertEqual(p.validated_wireguard_tunnel('bridge',settings)['id'],'bridge')
        self.assertIsNone(p.validated_wireguard_tunnel('',settings))
    def test_selected_export_uses_tunnel_config_without_changing_stored_keys(self):
        row={'id':'client','name':'test','serverIp':'main','inboundLinks':[],'wgPublicKey':'client-public','wgPrivateKey':'private','wgTunnelId':'bridge','wireguardConfig':'canonical-direct'}
        profile={'clientId':'client','tunnelId':'bridge','serverHost':'entry','wireguardConfig':'same-keys-via-entry'}
        with patch.object(p,'tunnel_client_profiles',return_value=[profile]):
            result=p.selected_wireguard_profiles({'nodeId':'main'},[dict(row)])[0]
        self.assertEqual(result['wireguardConfig'],'same-keys-via-entry');self.assertTrue(result['wgRouteActive'])
        self.assertEqual(result['wgPrivateKey'],row['wgPrivateKey']);self.assertEqual(row['wireguardConfig'],'canonical-direct')
    def test_unavailable_selection_never_falls_back_to_direct(self):
        row={'id':'client','name':'test','serverIp':'main','inboundLinks':[],'wgPublicKey':'public','wgTunnelId':'missing','wireguardConfig':'direct'}
        with patch.object(p,'tunnel_client_profiles',return_value=[]):result=p.selected_wireguard_profiles({'nodeId':'main'},[row])[0]
        self.assertEqual(result['wireguardConfig'],'');self.assertFalse(result['wgRouteActive']);self.assertTrue(result['wireguardRouteError'])
    def test_invalid_selection_rejects_creation_before_generating_keys(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(p,'ROOT',pathlib.Path(folder)),patch.object(p,'cluster_tunnel_inventory',return_value=[]),patch.object(p,'command') as command:
            p.save('settings.json',{'selectedProtocolIds':['wireguard']})
            with self.assertRaisesRegex(ValueError,'not connected'):p.client_model({'protocols':['wireguard'],'wgTunnelId':'missing'})
            command.assert_not_called()
