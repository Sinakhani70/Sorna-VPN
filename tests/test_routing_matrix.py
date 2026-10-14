import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('routing_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class RoutingMatrixTests(unittest.TestCase):
    def test_priority_and_default_round_trip(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command'):
            p.save('settings.json',{})
            p.save('xray.json',{'outbounds':[{'tag':'direct','protocol':'freedom'},{'tag':'block','protocol':'blackhole'}]})
            rows=[{'id':'late','priority':20,'enabled':True,'action':'DIRECT','conditions':{'domains':['full:example.org']}},{'id':'early','priority':1,'enabled':True,'action':'BLOCK','conditions':{'domains':['full:example.org']}}]
            p.rpc('applyRoutingRules',[rows])
            self.assertEqual(p.load('xray.json')['routing']['rules'][0]['outboundTag'],'block')
            (p.ROOT/'routing-state.json').unlink()
            self.assertEqual(len(p.rpc('getRoutes',[])),2)
    def test_prepared_and_committed_recovery(self):
        for phase in ['prepared','committed']:
            with self.subTest(phase=phase),tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)):
                old={'xray.json':{'old':True},'routing-state.json':None,'outbound-state.json':None}
                new={'xray.json':{'new':True},'routing-state.json':{'rules':[]},'outbound-state.json':{}}
                p.save('xray.json',new['xray.json'])
                p.save('routing-change.json',{'phase':phase,'old':old,'new':new})
                self.assertTrue(p.recover_routing_change(False))
                self.assertEqual({n:p.load(n) for n in old},new if phase=='committed' else old)
                self.assertFalse((p.ROOT/'routing-change.json').exists())
    def test_recovery_refuses_newer_configuration(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)):
            old={'xray.json':{},'routing-state.json':None,'outbound-state.json':None}
            p.save('routing-change.json',{'phase':'prepared','old':old,'new':old})
            p.save('xray.json',{'newer':True})
            with self.assertRaisesRegex(ValueError,'newer configuration'):p.recover_routing_change(False)
            self.assertEqual(p.load('xray.json'),{'newer':True})
    def test_client_condition_uses_installed_xray_email(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command'):
            p.save('settings.json',{})
            p.save('clients.json',[{'id':'client-1'}])
            p.save('xray.json',{'outbounds':[{'tag':'direct','protocol':'freedom'},{'tag':'block','protocol':'blackhole'}]})
            p.rpc('applyRoutingRules',[[{'id':'client','enabled':True,'action':'BLOCK','conditions':{'clientIds':['client-1']}}]])
            self.assertEqual(p.load('xray.json')['routing']['rules'][0]['user'],['client-1'])
            with self.assertRaisesRegex(ValueError,'client is not installed'):
                p.rpc('applyRoutingRules',[[{'id':'client','enabled':True,'action':'BLOCK','conditions':{'clientIds':['unknown']}}]])
    def test_balancer_fallback_installs_required_observatory(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command'):
            p.save('settings.json',{})
            p.save('xray.json',{'outbounds':[{'tag':'direct','protocol':'freedom'}]})
            p.rpc('applyRoutingRules',[[],[{'tag':'direct','protocol':'freedom','enabled':True}],[{'tag':'pool','strategy':'roundRobin','selector':['direct'],'fallbackTag':'direct','enabled':True}]])
            self.assertEqual(p.load('xray.json')['observatory']['subjectSelector'],['direct'])
    def test_explicit_restart_recovers_only_start_limit_once(self):
        from types import SimpleNamespace
        outcomes=[SimpleNamespace(returncode=1,stdout=''),SimpleNamespace(returncode=0,stdout='start-limit-hit'),SimpleNamespace(returncode=0,stdout=''),SimpleNamespace(returncode=0,stdout='')]
        with patch.object(p,'collect_client_usage'),patch.object(p,'load',return_value=[]),patch.object(p.subprocess,'run',side_effect=outcomes) as run:
            p.command(['systemctl','restart','sorna-xray'])
            self.assertEqual(run.call_count,4)
            self.assertEqual(run.call_args_list[2].args[0],['systemctl','reset-failed','sorna-xray'])

    def test_least_load_migration_preserves_custom_probe_destination_and_interval(self):
        for url_key in ['probeURL','probeUrl']:
            with self.subTest(url_key=url_key),tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command'):
                p.save('settings.json',{})
                p.save('xray.json',{'outbounds':[{'tag':'direct','protocol':'freedom'}],'observatory':{url_key:'https://health.example/204','probeInterval':'45s','subjectSelector':['existing']}})
                p.rpc('applyRoutingRules',[[],[{'tag':'direct','protocol':'freedom','enabled':True}],[{'tag':'pool','strategy':'leastLoad','selector':['direct'],'enabled':True}]])
                cfg=p.load('xray.json')
                self.assertNotIn('observatory',cfg)
                self.assertEqual(cfg['burstObservatory']['pingConfig']['destination'],'https://health.example/204')
                self.assertEqual(cfg['burstObservatory']['pingConfig']['interval'],'45s')
                self.assertEqual(cfg['burstObservatory']['subjectSelector'],['direct','existing'])

    def test_existing_burst_probe_configuration_survives_balancer_edit(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command'):
            p.save('settings.json',{})
            ping={'destination':'https://custom.example/204','interval':'30s','sampling':8,'timeout':'3s','httpMethod':'GET'}
            p.save('xray.json',{'outbounds':[{'tag':'direct','protocol':'freedom'}],'burstObservatory':{'pingConfig':ping,'subjectSelector':['existing']}})
            p.rpc('applyRoutingRules',[[],[{'tag':'direct','protocol':'freedom','enabled':True}],[{'tag':'pool','strategy':'leastLoad','selector':['direct'],'enabled':True}]])
            self.assertEqual(p.load('xray.json')['burstObservatory']['pingConfig'],ping)
