import copy
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
import control_plane as p

class CountryBalancerTests(unittest.TestCase):
    def config(self):
        return {'outbounds':[{'tag':'direct','protocol':'freedom'},{'tag':'block','protocol':'blackhole'}],'routing':{'rules':[{'ruleTag':'sorna-default','balancerTag':'pool'}],'balancers':[{'tag':'pool','selector':['direct']} ]}}

    def test_vpn_country_and_global_rules_preserve_default_balancer(self):
        cfg=self.config();original=copy.deepcopy(cfg)
        with patch.object(p,'installed_geodata',return_value={'counts':{'ir':5}}):
            rules=p.country_rules({'ir':{'mode':'vpn'},'all':{'mode':'vpn'}},cfg)
        self.assertEqual(len(rules),3)
        self.assertTrue(all(row.get('balancerTag')=='pool' and 'outboundTag' not in row for row in rules))
        self.assertEqual(rules[0]['domain'],['geosite:ir'])
        self.assertEqual(rules[1]['ip'],['geoip:ir'])
        self.assertEqual(rules[-1]['network'],'tcp,udp')
        self.assertEqual(cfg,original)

    def test_direct_and_block_country_modes_keep_explicit_targets(self):
        with patch.object(p,'installed_geodata',return_value={'counts':{'ir':5,'cn':4}}):
            rules=p.country_rules({'ir':{'mode':'direct'},'cn':{'mode':'block'}},self.config())
        self.assertEqual([row['outboundTag'] for row in rules],['direct','direct','block','block'])
        self.assertTrue(all('balancerTag' not in row for row in rules))
    def test_country_routing_and_split_dns_use_the_same_installed_category(self):
        cfg=self.config();state={'ir':{'mode':'direct','dnsMode':'split'},'ru':{'mode':'block','dnsMode':'local'}}
        def data(name):return {'counts':{'ir':5,'ru':9} if name=='geoip.dat' else {'category-ir':185,'category-ru':165}}
        with patch.object(p,'installed_geodata',side_effect=data):
            rules=p.country_rules(state,cfg);p.configure_country_dns(cfg,state,{})
        self.assertEqual([row['domain'] for row in rules if 'domain' in row],[['geosite:category-ir'],['geosite:category-ru']])
        self.assertEqual([row['domains'] for row in cfg['dns']['servers'] if isinstance(row,dict)],[['geosite:category-ir'],['geosite:category-ru']])
        self.assertEqual(p.country_domain_patterns('ir',{}),['domain:ir'])

    def test_missing_or_ambiguous_default_target_is_rejected(self):
        for target in [{'balancerTag':'missing'},{'outboundTag':'missing'},{'outboundTag':'direct','balancerTag':'pool'},{}]:
            cfg=self.config();cfg['routing']['rules']=[{'ruleTag':'sorna-default',**target}]
            with self.subTest(target=target),patch.object(p,'installed_geodata',return_value={'counts':{'ir':5}}):
                with self.assertRaisesRegex(ValueError,'not installed'):
                    p.country_rules({'ir':{'mode':'vpn'}},cfg)

    def test_default_without_explicit_rule_uses_first_installed_outbound(self):
        cfg=self.config();cfg['routing']['rules']=[]
        with patch.object(p,'installed_geodata',return_value={'counts':{'ir':5}}):
            self.assertTrue(all(row['outboundTag']=='direct' for row in p.country_rules({'ir':{'mode':'vpn'}},cfg)))

    def test_profile_rpc_commits_balancer_rules_and_restores_files_on_restart_failure(self):
        for fail in [False,True]:
            with self.subTest(fail=fail),tempfile.TemporaryDirectory() as directory,patch.object(p,'ROOT',pathlib.Path(directory)),patch.object(p,'installed_geodata',return_value={'counts':{'ir':5}}),patch.object(p,'country_profiles',return_value=[]):
                cfg=self.config();p.save('settings.json',{});p.save('xray.json',cfg)
                failed=[]
                def run(args,*unused):
                    if fail and args==['systemctl','restart','sorna-xray'] and not failed:
                        failed.append(True);raise ValueError('Injected restart failure')
                    return ''
                with patch.object(p,'command',side_effect=run):
                    if fail:
                        with self.assertRaisesRegex(ValueError,'Injected restart failure'):
                            p.rpc('updateCountryProfile',['profile-ir',{'mode':'vpn'}])
                        self.assertEqual(p.load('xray.json'),cfg)
                        self.assertEqual(p.load('country-routing.json'),{})
                    else:
                        p.rpc('updateCountryProfile',['profile-ir',{'mode':'vpn'}])
                        installed=p.load('xray.json')['routing']['rules']
                        self.assertTrue(all(row['balancerTag']=='pool' for row in installed))
                        self.assertEqual(p.load('country-routing.json')['ir']['mode'],'vpn')
                self.assertFalse((p.ROOT/'country-routing-change.json').exists())
                self.assertFalse((p.ROOT/'country-routing-candidate.json').exists())

    def test_matrix_save_keeps_country_rules_and_default_target_consistent(self):
        for keep_balancer in [True,False]:
            with self.subTest(keep_balancer=keep_balancer),tempfile.TemporaryDirectory() as directory,patch.object(p,'ROOT',pathlib.Path(directory)),patch.object(p,'installed_geodata',return_value={'counts':{'ir':5}}),patch.object(p,'command'):
                p.save('settings.json',{});p.save('xray.json',self.config())
                p.save('country-routing.json',{'ir':{'mode':'vpn'}})
                definitions=[{'tag':'direct','protocol':'freedom','enabled':True}]
                balancers=[{'tag':'pool','strategy':'roundRobin','selector':['direct'],'enabled':True}] if keep_balancer else []
                p.rpc('applyRoutingRules',[[],definitions,balancers])
                rules=p.load('xray.json')['routing']['rules']
                target={'balancerTag':'pool'} if keep_balancer else {'outboundTag':'direct'}
                self.assertEqual(len(rules),3)
                for rule in rules:
                    self.assertEqual({key:rule[key] for key in ['outboundTag','balancerTag'] if key in rule},target)

    def test_country_dns_does_not_use_bootstrap_ips_as_plaintext_fallback(self):
        for encryption in [{'enableDot':True},{'enableDoh':True},{'enableDoh':True,'dohUrl':'https://dns.example/query'}]:
            with self.subTest(encryption=encryption),patch.object(p,'installed_geodata',return_value={'counts':{'ir':5}}):
                cfg=self.config()
                p.configure_country_dns(cfg,{'ir':{'dnsMode':'split'}},{'dns':{'primaryDns':'1.1.1.1','secondaryDns':'8.8.8.8',**encryption}})
                self.assertEqual(cfg['dns']['servers'][-1],'localhost')
                self.assertNotIn('1.1.1.1',cfg['dns']['servers'])
                self.assertNotIn('8.8.8.8',cfg['dns']['servers'])

    def test_country_dns_preserves_manual_resolvers_and_plain_dns_choice(self):
        with patch.object(p,'installed_geodata',return_value={'counts':{'ir':5}}):
            manual={'address':'https://manual.example/query','domains':['full:example.org']}
            cfg=self.config();cfg['dns']={'servers':[manual],'queryStrategy':'UseIPv4'}
            p.configure_country_dns(cfg,{'ir':{'dnsMode':'split'}},{'dns':{'enableDot':True,'primaryDns':'1.1.1.1'}})
            self.assertIn(manual,cfg['dns']['servers'])
            self.assertEqual(cfg['dns']['queryStrategy'],'UseIPv4')
            plain=self.config()
            p.configure_country_dns(plain,{}, {'dns':{'primaryDns':'1.1.1.1'}})
            self.assertEqual(plain['dns']['servers'],['localhost'])
            p.configure_country_dns(plain,{}, {'dns':{'primaryDns':'9.9.9.9'}})
            self.assertEqual(plain['dns']['servers'],['localhost'])

if __name__=='__main__':unittest.main()
