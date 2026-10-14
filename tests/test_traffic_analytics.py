import datetime
import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('analytics_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)
RealDateTime=datetime.datetime

class Clock(RealDateTime):
    instant=RealDateTime(2026,10,10,12,tzinfo=datetime.timezone.utc)
    @classmethod
    def now(cls,tz=None):return cls.instant if tz else cls.instant.replace(tzinfo=None)

class TrafficAnalyticsTests(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory()
        self.root=patch.object(plane,'ROOT',pathlib.Path(self.folder.name));self.root.start()
        self.clock=patch.object(plane.datetime,'datetime',Clock);self.clock.start()
        Clock.instant=RealDateTime(2026,10,10,12,tzinfo=datetime.timezone.utc)
        self.client={'id':'cli-0123456789abcdef','protocolIds':['vless-reality'],'status':'ACTIVE'}
        self.settings={'selectedProtocolIds':['vless-reality']}
        plane.save('settings.json',self.settings)
    def tearDown(self):
        self.clock.stop();self.root.stop();self.folder.cleanup()
    def sample(self,value,seconds=0,epoch='a',available=None,source='xray-uplink'):
        Clock.instant+=datetime.timedelta(seconds=seconds)
        with patch.object(plane,'traffic_counters',return_value=({(self.client['id'],source):(epoch,value)},set(['vless-reality'] if available is None else available))):
            plane.collect_client_usage([self.client])
        return plane.traffic_analytics('24h',self.settings)
    def test_initial_lifetime_counter_is_not_backfilled_into_current_hour(self):
        first=self.sample(100)
        self.assertEqual(first['totals']['uploadBytes'],0)
        self.assertEqual(first['unattributedBytes'],100)
        self.assertFalse(first['complete'])
        second=self.sample(160,30)
        self.assertEqual(second['totals']['uploadBytes'],60)
        self.assertEqual(plane.load('client-usage.json')[self.client['id']]['totalBytes'],160)
        self.assertEqual(self.sample(160,30)['totals']['uploadBytes'],60)
    def test_long_gap_is_not_assigned_to_a_single_hour(self):
        self.sample(100)
        result=self.sample(300,600)
        self.assertEqual(result['totals']['uploadBytes'],0)
        self.assertEqual(result['unattributedBytes'],300)
    def test_engine_restart_counts_new_bytes_once(self):
        self.sample(0)
        self.sample(100,30)
        result=self.sample(25,30,epoch='b')
        self.assertEqual(result['totals']['uploadBytes'],125)
        self.assertEqual(self.sample(25,30,epoch='b')['totals']['uploadBytes'],125)
    def test_partial_protocol_coverage_is_retained_in_hour(self):
        self.settings['selectedProtocolIds'].append('ssh-direct');plane.save('settings.json',self.settings)
        self.sample(0)
        result=self.sample(100,30,available=['vless-reality','ssh-direct'])
        self.assertFalse(result['complete'])
        self.assertIn('ssh-direct',result['hours'][0]['missingProtocols'])
    def test_wireguard_combined_bytes_are_not_fabricated_as_upload_or_download(self):
        self.client['protocolIds']=['wireguard'];self.client['wgPublicKey']='public-key';self.settings={'selectedProtocolIds':['wireguard']};plane.save('settings.json',self.settings)
        self.sample(0,available=['wireguard'],source='wireguard-public-key')
        result=self.sample(200,30,available=['wireguard'],source='wireguard-public-key')
        self.assertEqual(result['totals'],{'uploadBytes':0,'downloadBytes':0,'wireguardBytes':200})
    def test_history_retention_and_period_filter(self):
        state={};available={'vless-reality'}
        for days in [31,2,0]:
            at=Clock.instant-datetime.timedelta(days=days)
            plane.record_traffic_history(state,{'uploadBytes':10,'downloadBytes':20,'wireguardBytes':0},0,available,self.settings,at,1)
        plane.save('client-usage.json',state)
        self.assertEqual(len(state['_analytics']['hours']),2)
        self.assertEqual(plane.traffic_analytics('1h',self.settings)['totals']['uploadBytes'],10)
        self.assertEqual(plane.traffic_analytics('7d',self.settings)['totals']['uploadBytes'],20)
    def test_unsupported_period_is_rejected(self):
        with self.assertRaises(ValueError):plane.traffic_analytics('forever',self.settings)

if __name__=='__main__':unittest.main()
