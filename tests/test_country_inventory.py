import pathlib,sys,tempfile,unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
import control_plane as p

class CountryInventoryTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=patch.object(p,'ROOT',pathlib.Path(self.tmp.name));self.root.start()
        p.save('xray.json',{'outbounds':[{'tag':'direct'}]})
    def tearDown(self):self.root.stop();self.tmp.cleanup()
    def dataset(self,name):
        return {'counts':{'ir':5,'cn':7,'ru':9} if name=='geoip.dat' else {'ir':12},'sha256':'a'*64,'updated':'2026-10-11T00:00:00Z'}
    def test_installed_profiles_expose_real_counts_and_saved_settings(self):
        p.save('country-routing.json',{'ir':{'mode':'block','dnsMode':'split'}})
        with patch.object(p,'installed_geodata',side_effect=self.dataset):rows=p.country_profiles()
        self.assertEqual(len(rows),4);self.assertTrue(all(row['canConfigure'] for row in rows))
        self.assertEqual((rows[0]['cidrCount'],rows[0]['domainCount'],rows[0]['mode'],rows[0]['dnsMode']),(5,12,'block','split'))
    def test_missing_files_return_explanation_instead_of_blank_screen(self):
        rows=p.country_profiles()
        self.assertEqual(len(rows),4);self.assertTrue(all(not row['canConfigure'] for row in rows))
        self.assertTrue(all('geoip.dat' in row['unavailableReason'] for row in rows))
        self.assertTrue(all(row['health']=='warning' for row in rows))
    def test_corrupt_dataset_does_not_hide_inventory(self):
        with patch.object(p,'installed_geodata',side_effect=ValueError('Truncated geodata')):rows=p.country_profiles()
        self.assertEqual(len(rows),4);self.assertFalse(rows[0]['canConfigure'])
    def test_no_xray_returns_installation_requirement(self):
        (p.ROOT/'xray.json').unlink()
        with patch.object(p,'installed_geodata',side_effect=self.dataset):rows=p.country_profiles()
        self.assertTrue(all('Install Xray' in row['unavailableReason'] for row in rows))
    def test_missing_country_only_disables_affected_region(self):
        def data(name):return {**self.dataset(name),'counts':{'ir':5}}
        with patch.object(p,'installed_geodata',side_effect=data):rows=p.country_profiles()
        self.assertEqual([row['canConfigure'] for row in rows],[True,False,False,True])
    def test_community_country_categories_are_counted_without_summing_overlapping_aliases(self):
        def data(name):return {**self.dataset(name),'counts':{'ir':5,'cn':7,'ru':9} if name=='geoip.dat' else {'category-ir':185,'category-ru':165,'cn':7}}
        with patch.object(p,'installed_geodata',side_effect=data):rows=p.country_profiles()
        self.assertEqual([row['domainCount'] for row in rows],[185,7,165,0])
        self.assertEqual(p.country_domain_category('ir',{'ir':2,'category-ir':185}),'ir')

if __name__=='__main__':unittest.main()
