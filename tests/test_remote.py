import importlib.util
import json
import hashlib
import pathlib
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

def module(name):
    spec=importlib.util.spec_from_file_location(name,pathlib.Path(__file__).parents[1]/'remote'/f'{name}.py')
    loaded=importlib.util.module_from_spec(spec);spec.loader.exec_module(loaded);return loaded

provision=module('provision')
plane=module('control_plane')
preflight=module('preflight')

class ProvisioningTests(unittest.TestCase):
    def wireguard_status(self, args, **kwargs):
        return SimpleNamespace(returncode=0 if self.wg_active else 3,stdout='enabled\n' if self.wg_enabled else 'disabled\n')

    def wireguard_command(self,args):
        action=args[1]
        if action in ['enable','disable']:
            self.wg_enabled=action=='enable'
            if '--now' in args:self.wg_active=self.wg_enabled
        elif action in ['start','stop']:self.wg_active=action=='start'
        return ''

    def test_restart_only_accepts_the_local_installed_node_identity(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'restart_vpn_services',return_value={'success':True}) as restart:
            plane.save('settings.json',{'nodeId':'de'})
            self.assertEqual(plane.rpc('restartServer',['de']),{'success':True})
            restart.assert_called_once()
            for args in [['main'],['unknown'],[],['de','main']]:
                with self.assertRaisesRegex(ValueError,'not this installed node'):plane.rpc('restartServer',args)
            self.assertEqual(restart.call_count,1)
    def test_shared_tls_material_is_checked_before_install_and_domain_paths_are_restricted(self):
        draft={'webPanel':{'domain':'vpn.example.org'},'certificateMaterial':{'domain':'vpn.example.org','fullchain':'certificate','privateKey':'key'}}
        with patch.object(provision,'run',return_value='same-public-key') as run,patch.object(provision,'write') as write:
            provision.certificates(draft)
            self.assertEqual([call.args[0] for call in write.call_args_list],['/etc/letsencrypt/live/vpn.example.org/fullchain.pem','/etc/letsencrypt/live/vpn.example.org/privkey.pem'])
            self.assertEqual(run.call_args_list[0].args[0][:2],['openssl','verify'])
            self.assertTrue(any('-checkhost' in call.args[0] for call in run.call_args_list))
        with patch.object(provision,'run',side_effect=ValueError('untrusted chain')),patch.object(provision,'write') as write:
            with self.assertRaisesRegex(ValueError,'untrusted'):provision.certificates(draft)
            write.assert_not_called()
        malicious={'webPanel':{'domain':'../../escape'},'certificateMaterial':{'domain':'../../escape','fullchain':'certificate','privateKey':'key'}}
        with self.assertRaisesRegex(ValueError,'domain'):provision.validate_shared_certificate(malicious)
    def test_shared_ssh_preflight_requires_supported_privileged_systemd_ubuntu(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(preflight.platform,'machine',return_value='x86_64'),patch.object(preflight.os,'geteuid',return_value=0,create=True):
            root=pathlib.Path(tmp);(root/'etc').mkdir();(root/'etc/os-release').write_text('ID=ubuntu\nVERSION_ID="24.04"\n');(root/'run/systemd/system').mkdir(parents=True)
            self.assertEqual(preflight.inspect_server(root)['architecture'],'x86_64');self.assertFalse(preflight.inspect_server(root)['installed'])
            with patch.object(preflight.os,'geteuid',return_value=1000):
                with self.assertRaisesRegex(ValueError,'sudo'):preflight.inspect_server(root)
            with patch.object(preflight.platform,'machine',return_value='armv7l'):
                with self.assertRaisesRegex(ValueError,'architecture'):preflight.inspect_server(root)
            (root/'etc/os-release').write_text('ID=debian\nVERSION_ID=12\n')
            with self.assertRaisesRegex(ValueError,'Ubuntu'):preflight.inspect_server(root)
    def test_wireguard_dns_override_is_independent_and_can_be_cleared(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            settings={'selectedProtocolIds':['wireguard'],'dns':{'primaryDns':'1.1.1.1'}};plane.save('settings.json',settings)
            plane.rpc('setWireguardDns',['9.9.9.9, 2001:4860:4860::8888,9.9.9.9'])
            saved=plane.load('settings.json');self.assertEqual(saved['dns'],settings['dns']);self.assertEqual(plane.wireguard_client_dns(saved),['9.9.9.9','2001:4860:4860::8888'])
            for value in ['localhost','127.0.0.1','::','224.0.0.1','https://dns.example/dns-query','1.1.1.1; command']:
                with self.subTest(value=value),self.assertRaises(ValueError):plane.rpc('setWireguardDns',[value])
                self.assertEqual(plane.load('settings.json'),saved)
            with patch.object(plane,'audit',side_effect=ValueError('audit failed')):
                with self.assertRaisesRegex(ValueError,'audit failed'):plane.rpc('setWireguardDns',['8.8.8.8'])
            self.assertEqual(plane.load('settings.json'),saved)
            plane.rpc('setWireguardDns',['']);self.assertEqual(plane.wireguard_client_dns(plane.load('settings.json')),[])
    def test_wireguard_profile_batch_reads_current_server_key_once(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',side_effect=['first-public','rotated-public']) as command:
            (plane.ROOT/'wireguard-private.key').write_text('first-private')
            settings={'host':'192.0.2.1','ports':{'wireguard':51820}}
            clients=[{'id':str(index),'wgPrivateKey':f'private-{index}','wgAllowedIps':f'10.77.0.{index+2}/32','wgPresharedKey':f'psk-{index}'} for index in range(20)]
            first=plane.current_client_profiles(settings,clients)
            self.assertEqual(command.call_count,1)
            self.assertIn('MTU = 1280\n',first[0]['wireguardConfig'])
            for index,row in enumerate(first):
                self.assertIn('PublicKey = first-public',row['wireguardConfig']);self.assertIn(f'PrivateKey = private-{index}\n',row['wireguardConfig'])
            (plane.ROOT/'wireguard-private.key').write_text('rotated-private')
            second=plane.current_client_profiles(settings,clients)
            self.assertEqual(command.call_count,2);self.assertIn('PublicKey = rotated-public',second[0]['wireguardConfig']);self.assertEqual(command.call_args.args[1],'rotated-private\n')
            plane.current_client_profiles(settings,[{'id':'xray-only'}]);self.assertEqual(command.call_count,2)
    def test_reinstallation_preserves_wireguard_client_endpoint(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);(root/'settings.json').write_text(json.dumps({'wireguardEndpoint':'vpn.example.org','disabledProtocolIds':['wireguard'],'hysteriaTunnelId':'hy-route','xrayInboundTunnels':{'vless-reality':'xray-route','removed-inbound':'old-route'}}))
            original_path=pathlib.Path
            def path_for(value):return root/'web' if str(value)=='/var/www/sorna' else original_path(value)
            draft={'controlPlaneSource':'source','provisionSource':'source','ports':{'wireguard':51820,'hysteria2':8444,'vless-reality':18443},'selectedProtocolIds':['wireguard','hysteria2','vless-reality'],'dns':{},'mainServer':{'ip':'192.0.2.1'},'webPanel':{'username':'admin','password':'fixture-password','port':9000,'domain':'','enableTls':False}}
            with patch.object(provision,'ROOT',root),patch.object(provision.pathlib,'Path',side_effect=path_for),patch.object(provision,'write') as writer,patch.object(provision,'run'),patch.object(provision,'unit'):
                provision.panel(draft)
            saved=json.loads(next(call.args[1] for call in writer.call_args_list if call.args[0]==root/'settings.json'))
            self.assertEqual(saved['wireguardEndpoint'],'vpn.example.org');self.assertEqual(saved['host'],'192.0.2.1');self.assertEqual(saved['disabledProtocolIds'],['wireguard'])
            self.assertEqual(saved['hysteriaTunnelId'],'hy-route')
            self.assertEqual(saved['xrayInboundTunnels'],{'vless-reality':'xray-route'})
    def test_wireguard_endpoint_is_validated_persisted_and_rolled_back(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            settings={'host':'192.0.2.1','ports':{'wireguard':51820},'selectedProtocolIds':['wireguard']};plane.save('settings.json',settings)
            for invalid in ['','127.0.0.1','0.0.0.0','::','[2001:db8::1]','host:51820','bad\nhost','host/path','999.1.1.1','-bad.example',' bad.example']:
                with self.subTest(invalid=invalid),self.assertRaises(ValueError):plane.rpc('setWireguardEndpoint',[invalid])
                self.assertEqual(plane.load('settings.json'),settings)
            plane.rpc('setWireguardEndpoint',['VPN.Example.org']);self.assertEqual(plane.load('settings.json')['wireguardEndpoint'],'vpn.example.org')
            self.assertEqual(plane.load('settings.json')['host'],'192.0.2.1')
            with patch.object(plane,'audit',side_effect=ValueError('audit failed')):
                with self.assertRaisesRegex(ValueError,'audit failed'):plane.rpc('setWireguardEndpoint',['2001:db8::1'])
            self.assertEqual(plane.load('settings.json')['wireguardEndpoint'],'vpn.example.org')
    def test_wireguard_profiles_use_current_endpoint_port_dns_and_preserve_identity(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',return_value='server-public'):
            (plane.ROOT/'wireguard-private.key').write_text('server-private')
            settings={'host':'192.0.2.1','ports':{'wireguard':51821},'selectedProtocolIds':['wireguard'],'wireguardEndpoint':'2001:db8::1','dns':{'primaryDns':'1.1.1.1'}};plane.save('settings.json',settings)
            client={'id':'real','wgPrivateKey':'client-private','wgAllowedIps':'10.77.0.2/32','wgPresharedKey':'client-psk','wireguardConfig':'obsolete','uuid':'kept'};plane.save('clients.json',[client])
            current=plane.rpc('getClients',[])[0]
            self.assertIn('Endpoint = [2001:db8::1]:51821',current['wireguardConfig']);self.assertIn('DNS = 1.1.1.1',current['wireguardConfig']);self.assertIn('PrivateKey = client-private',current['wireguardConfig']);self.assertEqual(current['uuid'],'kept')
            self.assertEqual(plane.load('clients.json'),[client])
    def test_wireguard_port_recovers_firewall_mutation_when_command_times_out(self):
        for operation in ['-I','-D']:
            with self.subTest(operation=operation),tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'WG_CONFIG',pathlib.Path(tmp)/'wg.conf'),patch.object(plane,'FIREWALL_SCRIPT',pathlib.Path(tmp)/'firewall.sh'):
                rules={51820};failed=[False]
                def execute(args):
                    if args[0]=='iptables':
                        port=int(args[args.index('--dport')+1])
                        if args[1]=='-I':rules.add(port)
                        elif args[1]=='-D':rules.discard(port)
                        if args[1]==operation and not failed[0]:
                            failed[0]=True;raise plane.subprocess.TimeoutExpired(args,10)
                    return ''
                def check(args,**kwargs):
                    from types import SimpleNamespace
                    return SimpleNamespace(returncode=0 if int(args[args.index('--dport')+1]) in rules else 1)
                settings={'ports':{'wireguard':51820},'selectedProtocolIds':['wireguard'],'disabledProtocolIds':['wireguard']};plane.save('settings.json',settings)
                original='[Interface]\nListenPort = 51820\n';plane.WG_CONFIG.write_text(original);tail='INPUT -p udp --dport 51820 -m comment --comment sorna -j ACCEPT';script='iptables -C '+tail+' || iptables -I '+tail;plane.FIREWALL_SCRIPT.write_text(script)
                with patch.object(plane,'command',side_effect=execute),patch.object(plane.subprocess,'run',side_effect=check):
                    with self.assertRaises(plane.subprocess.TimeoutExpired):plane.rpc('setWireguardPort',[51821])
                self.assertEqual(rules,{51820});self.assertEqual(plane.WG_CONFIG.read_text(),original);self.assertEqual(plane.FIREWALL_SCRIPT.read_text(),script);self.assertEqual(plane.load('settings.json'),settings)
    def test_active_wireguard_port_is_verified_and_restored_after_failure(self):
        runtime=[51820]
        def execute(args):
            if args[:3]==['wg','show','sorna0']:return str(runtime[0])
            if args[:3]==['wg','set','sorna0']:runtime[0]=int(args[-1])
            return ''
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'WG_CONFIG',pathlib.Path(tmp)/'wg.conf'),patch.object(plane,'FIREWALL_SCRIPT',pathlib.Path(tmp)/'firewall.sh'),patch.object(plane,'command',side_effect=execute),patch.object(plane.subprocess,'run') as firewall:
            firewall.return_value.returncode=1;plane.save('settings.json',{'ports':{'wireguard':51820},'selectedProtocolIds':['wireguard']})
            original='[Interface]\nListenPort = 51820\n';plane.WG_CONFIG.write_text(original);tail='INPUT -p udp --dport 51820 -m comment --comment sorna -j ACCEPT';plane.FIREWALL_SCRIPT.write_text('iptables -C '+tail+' || iptables -I '+tail)
            with patch.object(plane,'audit',side_effect=ValueError('audit failed')):
                with self.assertRaisesRegex(ValueError,'audit failed'):plane.rpc('setWireguardPort',[51821])
            self.assertEqual(runtime[0],51820);self.assertEqual(plane.WG_CONFIG.read_text(),original);self.assertEqual(plane.load('settings.json')['ports']['wireguard'],51820)
            plane.rpc('setWireguardPort',[51821]);self.assertEqual(runtime[0],51821);self.assertEqual(plane.load('settings.json')['ports']['wireguard'],51821)
    def test_wireguard_port_updates_owned_files_and_preserves_other_rules(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'WG_CONFIG',pathlib.Path(tmp)/'wg.conf'),patch.object(plane,'FIREWALL_SCRIPT',pathlib.Path(tmp)/'firewall.sh'),patch.object(plane,'command',return_value='') as cmd,patch.object(plane.subprocess,'run') as firewall:
            firewall.return_value.returncode=1
            settings={'ports':{'wireguard':51820,'ssh-direct':2222},'selectedProtocolIds':['wireguard'],'disabledProtocolIds':['wireguard']};plane.save('settings.json',settings)
            plane.WG_CONFIG.write_text('[Interface]\nListenPort = 51820\n[Peer]\nPublicKey = kept\n')
            tail='INPUT -p udp --dport 51820 -m comment --comment sorna -j ACCEPT';other='iptables -I INPUT -p tcp --dport 2222 -j ACCEPT\n';plane.FIREWALL_SCRIPT.write_text('iptables -C '+tail+' || iptables -I '+tail+'\n'+other)
            plane.rpc('setWireguardPort',[51821]);self.assertEqual(plane.load('settings.json')['ports']['wireguard'],51821);self.assertIn('ListenPort = 51821',plane.WG_CONFIG.read_text());self.assertIn(other,plane.FIREWALL_SCRIPT.read_text());self.assertNotIn('--dport 51820',plane.FIREWALL_SCRIPT.read_text())
            self.assertTrue(all(call.args[0][0]!='wg' for call in cmd.call_args_list))
            previous_config=plane.WG_CONFIG.read_text();previous_rules=plane.FIREWALL_SCRIPT.read_text()
            with patch.object(plane,'audit',side_effect=ValueError('audit failed')):
                with self.assertRaisesRegex(ValueError,'audit failed'):plane.rpc('setWireguardPort',[51822])
            self.assertEqual(plane.WG_CONFIG.read_text(),previous_config);self.assertEqual(plane.FIREWALL_SCRIPT.read_text(),previous_rules);self.assertEqual(plane.load('settings.json')['ports']['wireguard'],51821)
            self.assertFalse(any(call.args[0][:2]==['iptables','-D'] for call in cmd.call_args_list))
    def test_wireguard_port_rejects_collisions_before_mutation(self):
        with patch.object(plane,'command') as cmd:
            with self.assertRaisesRegex(ValueError,'conflicts'):plane.change_wireguard_port(2222,{'ports':{'wireguard':51820,'ssh-direct':2222},'selectedProtocolIds':['wireguard']})
            cmd.assert_not_called()
    def test_wireguard_port_rejects_bound_tunnel_before_mutation(self):
        for record,inventory in [({'side':'exit','targetPorts':{'wireguard':51820}},[]),({},[{'exitServerId':'main','ports':{'wireguard':51821}}])]:
            with self.subTest(record=record),tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as cmd:
                (plane.ROOT/'tunnel/current').mkdir(parents=True)
                plane.save('tunnel/current/metadata.json',record)
                plane.save('inventory-tunnels.json',inventory)
                with self.assertRaisesRegex(ValueError,'used by a tunnel'):
                    plane.change_wireguard_port(51822,{'nodeId':'main','ports':{'wireguard':51820},'selectedProtocolIds':['wireguard']})
                cmd.assert_not_called()

    def test_wireguard_reinstallation_preserves_explicit_mtu(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(provision,'ROOT',pathlib.Path(tmp)):
            existing=pathlib.Path(tmp)/'wireguard.conf';existing.write_text('[Interface]\nPrivateKey = existing-key\nListenPort = 51820\nMTU = 1300\n');(provision.ROOT/'wireguard-private.key').write_text('existing-key')
            original_path=pathlib.Path
            def path_for(value):return existing if str(value)=='/etc/wireguard/sorna0.conf' else original_path(value)
            with patch.object(provision.pathlib,'Path',side_effect=path_for),patch.object(provision,'write') as writer,patch.object(provision,'run',side_effect=lambda args: '[{"dev":"eth0"}]' if args[0]=='ip' else ''):
                provision.wireguard({'ports':{'wireguard':51820}})
            self.assertEqual(existing.read_text(),'[Interface]\nPrivateKey = existing-key\nListenPort = 51820\nMTU = 1300\n');self.assertFalse(any(str(call.args[0])=='/etc/wireguard/sorna0.conf' for call in writer.call_args_list))
    def test_wireguard_mtu_can_be_added_to_fresh_auto_mtu_configuration(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'WG_CONFIG',pathlib.Path(tmp)/'wireguard.conf'),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{'selectedProtocolIds':['wireguard'],'disabledProtocolIds':['wireguard']});original='[Interface]\nAddress = 10.77.0.1/24\n[Peer]\nPublicKey = kept\n';plane.WG_CONFIG.write_text(original)
            plane.rpc('setWireguardMtu',[1300]);self.assertEqual(plane.WG_CONFIG.read_text().replace('MTU = 1300\n',''),original);cmd.assert_not_called()
    def test_wireguard_mtu_disabled_interface_persists_without_starting_service(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'WG_CONFIG',pathlib.Path(tmp)/'wireguard.conf'),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{'selectedProtocolIds':['wireguard'],'disabledProtocolIds':['wireguard']});plane.WG_CONFIG.write_text('[Interface]\nMTU = 1420\nPostUp = preserved\n')
            plane.rpc('setWireguardMtu',[1300]);self.assertIn('MTU = 1300\nPostUp = preserved',plane.WG_CONFIG.read_text());cmd.assert_not_called()
    def test_wireguard_mtu_audit_failure_restores_runtime_and_file(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'WG_CONFIG',pathlib.Path(tmp)/'wireguard.conf'),patch.object(plane,'command',side_effect=['','[{"mtu": 1380}]','','']) as cmd:
            plane.save('settings.json',{'selectedProtocolIds':['wireguard']});original='[Interface]\nMTU = 1420\n';plane.WG_CONFIG.write_text(original)
            with patch.object(plane,'audit',side_effect=ValueError('audit failed')):
                with self.assertRaisesRegex(ValueError,'audit failed'):plane.rpc('setWireguardMtu',[1300])
            self.assertEqual(plane.WG_CONFIG.read_text(),original);self.assertEqual(cmd.call_args.args[0][-1],'1380')
    def test_cpu_metrics_use_counter_deltas_without_double_counting_guest_time(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)/'state'),patch.object(plane,'PROC_ROOT',pathlib.Path(tmp)/'proc'):
            plane.ROOT.mkdir();plane.PROC_ROOT.mkdir();boot=plane.PROC_ROOT/'sys/kernel/random';boot.mkdir(parents=True);(boot/'boot_id').write_text('boot-one')
            def stat(user,idle,wait=0,guest=0,count=1):(plane.PROC_ROOT/'stat').write_text(f'cpu {user} 0 0 {idle} {wait} 0 0 0 {guest} 0\n'+''.join(f'cpu{i} 0 0 0 0 0 0 0 0\n' for i in range(count)))
            stat(100,900)
            with patch.object(plane.time,'monotonic',return_value=10):self.assertFalse(plane.cpu_metrics()['cpuMetricsAvailable'])
            stat(150,950,guest=50)
            with patch.object(plane.time,'monotonic',return_value=12):self.assertEqual(plane.cpu_metrics()['cpuUsage'],50)
            stat(150,1000,wait=50,guest=50)
            with patch.object(plane.time,'monotonic',return_value=14):self.assertEqual(plane.cpu_metrics()['cpuUsage'],0)
            stat(150,1000,wait=50,guest=50,count=2)
            with patch.object(plane.time,'monotonic',return_value=16):self.assertFalse(plane.cpu_metrics()['cpuMetricsAvailable'])
    def test_network_rates_measure_uplink_deltas_and_preserve_real_zero(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)/'state'),patch.object(plane,'PROC_ROOT',pathlib.Path(tmp)/'proc'):
            plane.ROOT.mkdir();net=plane.PROC_ROOT/'net';net.mkdir(parents=True);boot=plane.PROC_ROOT/'sys/kernel/random';boot.mkdir(parents=True);(boot/'boot_id').write_text('boot-one')
            (net/'route').write_text('Iface Destination Gateway Flags\neth0 00000000 00000000 0003\n')
            def counters(rx,tx):(net/'dev').write_text('header\nheader\neth0: '+str(rx)+' 0 0 0 0 0 0 0 '+str(tx)+' 0 0 0 0 0 0 0\nlo: 99999999 0 0 0 0 0 0 0 99999999 0 0 0 0 0 0 0\n')
            counters(0,0)
            with patch.object(plane.time,'monotonic',return_value=10):self.assertFalse(plane.network_rates()['networkMetricsAvailable'])
            counters(1000000,2000000)
            with patch.object(plane.time,'monotonic',return_value=12):
                result=plane.network_rates();self.assertEqual(result['networkRxMbps'],4);self.assertEqual(result['networkTxMbps'],8)
            with patch.object(plane.time,'monotonic',return_value=14):
                result=plane.network_rates();self.assertTrue(result['networkMetricsAvailable']);self.assertEqual(result['networkRxMbps'],0)
            (boot/'boot_id').write_text('boot-two')
            with patch.object(plane.time,'monotonic',return_value=16):self.assertFalse(plane.network_rates()['networkMetricsAvailable'])
    def test_dns_probe_status_expires_and_tracks_configuration(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as command,patch.object(plane.time,'monotonic',side_effect=[10,10.012]),patch.object(plane.time,'time',return_value=1000),patch.object(plane.subprocess,'run') as systemctl:
            systemctl.return_value.returncode=0
            plane.save('settings.json',{'dns':{'preset':'system'}})
            self.assertEqual(plane.rpc('testDns',[]),{'success':True,'latencyMs':12})
            command.assert_called_once_with(['resolvectl','--cache=no','--legend=no','query','github.com'],timeout=8)
            self.assertEqual(plane.rpc('getGlobalDns',[])['status'],'active')
            with patch.object(plane.time,'time',return_value=1301):self.assertEqual(plane.rpc('getGlobalDns',[])['status'],'untested')
            plane.save('settings.json',{'dns':{'preset':'google'}});self.assertEqual(plane.rpc('getGlobalDns',[])['status'],'untested')
    def test_failed_dns_probe_never_reuses_previous_latency(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',side_effect=ValueError('query failed')),patch.object(plane.subprocess,'run') as systemctl:
            systemctl.return_value.returncode=0;plane.save('settings.json',{'dns':{'preset':'system','lastTestedLatencyMs':7}})
            self.assertFalse(plane.rpc('testDns',[])['success'])
            result=plane.rpc('getGlobalDns',[]);self.assertEqual(result['status'],'degraded');self.assertNotIn('lastTestedLatencyMs',result)
    def test_clear_logs_returns_retained_service_events_immediately(self):
        service={'id':'journal-event','timestamp':'2026-01-01T00:00:00+00:00','message':'retained service error'}
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'journal_logs',return_value=[service]):
            plane.save('settings.json',{});plane.save('logs.json',[{'id':'old-audit','message':'old audit'}])
            result=plane.rpc('clearLogs',[])
            self.assertIn(service,result);self.assertEqual(len(result),2)
            self.assertEqual(result,plane.rpc('getLogs',[]));self.assertNotIn('old-audit',[row['id'] for row in result])
    def test_journal_logs_map_real_fields_and_limit_unit_scope(self):
        row={'MESSAGE':'Service failed','PRIORITY':'3','UNIT':'sorna-xray.service','__REALTIME_TIMESTAMP':'1700000000000000','__CURSOR':'stable'}
        outside={**row,'UNIT':'ssh.service','MESSAGE':'administrative session'}
        with patch.object(plane,'command',return_value=json.dumps(row)+'\n'+json.dumps(outside)) as cmd:
            result=plane.journal_logs({'selectedProtocolIds':['vless-reality']})
            self.assertEqual(len(result),1);self.assertEqual(result[0]['severity'],'error');self.assertEqual(result[0]['message'],'Service failed')
            self.assertNotIn('ssh.service',cmd.call_args.args[0]);self.assertIn('--lines=200',cmd.call_args.args[0])
    def test_journal_read_failure_reports_unavailable(self):
        with patch.object(plane,'command',side_effect=ValueError('unavailable')):
            result=plane.journal_logs({});self.assertEqual(result[0]['result'],'warning');self.assertIn('could not be read',result[0]['message'])
    def test_clear_logs_persists_clear_event_without_touching_service_logs(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'journal_logs',return_value=[]),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{});plane.save('logs.json',[{'message':'old event'}])
            result=plane.rpc('clearLogs',[])
            self.assertEqual(len(result),1);self.assertIn('cleared',result[0]['message']);self.assertEqual(plane.rpc('getLogs',[]),result);cmd.assert_not_called()
    def test_clear_logs_audit_failure_restores_previous_log(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            plane.save('settings.json',{});previous=[{'message':'preserved event'}];plane.save('logs.json',previous)
            with patch.object(plane,'audit',side_effect=ValueError('write failed')):
                with self.assertRaisesRegex(ValueError,'write failed'):plane.rpc('clearLogs',[])
            self.assertEqual(plane.load('logs.json'),previous)
    def test_certificate_key_inspection_with_real_generated_certificates(self):
        import shutil
        executable=shutil.which('openssl')
        bundled=pathlib.Path('C:/Program Files/Git/usr/bin/openssl.exe')
        if not executable and bundled.exists():executable=str(bundled)
        if not executable:self.skipTest('OpenSSL executable unavailable')
        original_command=plane.command
        def actual(args,input=None,timeout=120):return original_command([executable,*args[1:]],input=input,timeout=timeout)
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'command',side_effect=actual):
            for key,options in [('RSA-2048',['-newkey','rsa:2048']),('ECC-P256',['-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1']),('ECC-P384',['-newkey','ec','-pkeyopt','ec_paramgen_curve:secp384r1'])]:
                with self.subTest(key=key):
                    certificate=pathlib.Path(tmp)/'certificate.pem'
                    plane.command(['openssl','req','-x509','-nodes',*options,'-keyout',str(pathlib.Path(tmp)/'private.pem'),'-out',str(certificate),'-days','1','-subj','/CN=local-certificate-test'])
                    self.assertEqual(plane.certificate_key_type(certificate),key)
    def test_certificate_issuance_rejects_mismatched_public_key_before_policy_changes(self):
        with patch.object(plane,'certificates',return_value=[{'status':'Healthy','keyType':'RSA-2048'}]),patch.object(plane,'renewal_file') as renewal:
            with self.assertRaisesRegex(ValueError,'key type'):plane.finish_certificate_issuance('vpn.example.org',True,'ECC-P256','',{})
            renewal.assert_not_called()
    def test_certificate_key_inspection_reads_public_key_instead_of_signature_algorithm(self):
        outputs=[('Signature Algorithm: ecdsa-with-SHA256\nPublic Key Algorithm: rsaEncryption\nPublic-Key: (2048 bit)','RSA-2048'),('Public Key Algorithm: id-ecPublicKey\nASN1 OID: prime256v1','ECC-P256'),('Public Key Algorithm: id-ecPublicKey\nASN1 OID: secp384r1','ECC-P384'),('Public Key Algorithm: ED25519',None)]
        for text,expected in outputs:
            with self.subTest(expected=expected),patch.object(plane,'command',return_value=text):
                self.assertEqual(plane.certificate_key_type(pathlib.Path('certificate.pem')),expected)
    def test_certificate_post_issuance_failure_reports_partial_completion(self):
        with patch.object(plane,'certificate_dns',return_value='verified'),patch.object(plane,'command') as cmd,patch.object(plane,'finish_certificate_issuance',side_effect=ValueError('TLS reload failed')):
            with self.assertRaisesRegex(ValueError,'Certbot completed.*TLS reload failed'):
                plane.issue_certificate({'domain':'vpn.example.org','serverId':'main'},{'domain':'vpn.example.org'})
            self.assertEqual(cmd.call_args_list[-1].args[0][0],'certbot')
    def test_certificate_issuance_uses_requested_key_and_scoped_webroot_command(self):
        for key,expected in [('RSA-2048','2048'),('ECC-P256','secp256r1'),('ECC-P384','secp384r1')]:
            with self.subTest(key=key),tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'RENEWAL_ROOT',pathlib.Path(tmp)),patch.object(plane,'certificate_dns',return_value='verified'),patch.object(plane,'certificates',return_value=[{'id':'vpn.example.org','status':'Healthy','keyType':key}]),patch.object(plane,'command') as cmd:
                path=pathlib.Path(tmp)/'vpn.example.org.conf';path.write_text('[renewalparams]\nauthenticator = webroot\n')
                settings={'domain':'vpn.example.org','host':'203.0.113.7','selectedProtocolIds':['ssh-tls'],'panelTls':True}
                result=plane.issue_certificate({'domain':'VPN.Example.org','serverId':'main','keyType':key,'autoRenew':False,'email':'owner@example.org'},settings)
                issuance=[call for call in cmd.call_args_list if call.args[0][0]=='certbot'];self.assertEqual(len(issuance),1)
                args=issuance[0].args[0];self.assertIn(expected,args);self.assertEqual(args[args.index('--cert-name')+1],'vpn.example.org');self.assertEqual(issuance[0].kwargs,{'timeout':300})
                self.assertFalse(plane.renewal_policy(path.read_text()));self.assertEqual(result['keyType'],key)
                units=[call.args[0][-1] for call in cmd.call_args_list if call.args[0][:2]==['systemctl','reload-or-restart']];self.assertEqual(units,['nginx','sorna-sshd-tls','sorna-stunnel'])
    def test_certificate_issuance_rejects_invalid_requests_before_commands(self):
        settings={'domain':'vpn.example.org','host':'203.0.113.7'}
        with patch.object(plane,'command') as cmd:
            for changes in [{'domain':'other.example.org'},{'serverId':'other'},{'keyType':'unsafe'},{'autoRenew':'false'},{'email':'--bad@example.org\n--flag'}]:
                params={'domain':'vpn.example.org','serverId':'main',**changes}
                with self.assertRaises(ValueError):plane.issue_certificate(params,settings)
            cmd.assert_not_called()
    def test_certificate_issuance_dns_mismatch_never_contacts_acme(self):
        with patch.object(plane,'certificate_dns',return_value='propagating'),patch.object(plane,'command') as cmd:
            with self.assertRaisesRegex(ValueError,'DNS'):plane.issue_certificate({'domain':'vpn.example.org','serverId':'main'},{'domain':'vpn.example.org'})
            cmd.assert_not_called()
    def test_certificate_issuance_invalid_result_does_not_reload_services(self):
        with patch.object(plane,'certificate_dns',return_value='verified'),patch.object(plane,'command') as cmd,patch.object(plane,'certificates',return_value=[{'status':'Invalid'}]):
            with self.assertRaisesRegex(ValueError,'invalid after'):plane.issue_certificate({'domain':'vpn.example.org','serverId':'main'},{'domain':'vpn.example.org'})
            self.assertEqual(cmd.call_count,3)
    def test_certificate_dns_checks_all_addresses_against_installed_server(self):
        with patch.object(plane,'command',return_value='["203.0.113.7"]'):
            self.assertEqual(plane.certificate_dns(' VPN.Example.org ',{'host':'203.0.113.7'}),'verified')
        with patch.object(plane,'command',return_value='["203.0.113.7", "2001:db8::9"]'):
            self.assertEqual(plane.certificate_dns('vpn.example.org',{'host':'203.0.113.7'}),'propagating')
        with patch.object(plane,'command',return_value='["203.0.113.8"]'):
            self.assertEqual(plane.certificate_dns('vpn.example.org',{'host':'203.0.113.7'}),'propagating')
    def test_certificate_dns_failure_is_not_success_and_invalid_domain_does_not_resolve(self):
        with patch.object(plane,'command',side_effect=ValueError('resolver failed')):
            self.assertEqual(plane.certificate_dns('vpn.example.org',{'host':'203.0.113.7'}),'failed')
        with patch.object(plane,'command') as cmd:
            for domain in ['--help','bad;name.example.org','-bad.example.org','vpn..example.org']:
                with self.assertRaisesRegex(ValueError,'domain'):plane.certificate_dns(domain,{'host':'203.0.113.7'})
            cmd.assert_not_called()
    def test_certificate_dns_rpc_uses_saved_host_instead_of_client_claim(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',return_value='["203.0.113.8"]'):
            plane.save('settings.json',{'host':'203.0.113.7'})
            self.assertEqual(plane.rpc('validateCertDns',['vpn.example.org','203.0.113.8']),'propagating')
    def test_renewal_policy_preserves_nested_certbot_settings(self):
        original='version = 1.21\n[renewalparams]\nauthenticator = webroot\n[[webroot_map]]\nvpn.example.org = /var/www/html\n'
        updated=plane.renewal_policy(original,False)
        self.assertFalse(plane.renewal_policy(updated))
        self.assertEqual(updated.replace('autorenew = False\n',''),original)
        self.assertTrue(plane.renewal_policy(plane.renewal_policy(updated,True)))
        with self.assertRaisesRegex(ValueError,'Duplicate'):plane.renewal_policy('[renewalparams]\nautorenew = True\nautorenew = False\n')
    def test_certificate_policy_toggle_is_scoped_and_does_not_change_services(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)/'state'),patch.object(plane,'RENEWAL_ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as cmd:
            plane.ROOT.mkdir();plane.save('settings.json',{'domain':'vpn.example.org'})
            certificate=pathlib.Path(tmp)/'vpn.example.org.conf';original='[renewalparams]\nauthenticator = webroot\n';certificate.write_text(original)
            other=pathlib.Path(tmp)/'other.example.org.conf';other.write_text(original)
            self.assertTrue(plane.rpc('toggleCertAutoRenew',['vpn.example.org']))
            self.assertFalse(plane.certificates({'domain':'vpn.example.org'})[0]['autoRenew'])
            self.assertEqual(other.read_text(),original);cmd.assert_not_called()
            with self.assertRaisesRegex(ValueError,'not found'):plane.rpc('toggleCertAutoRenew',['other.example.org'])
            plane.rpc('toggleCertAutoRenew',['vpn.example.org']);self.assertTrue(plane.renewal_policy(certificate.read_text()))
    def test_certificate_policy_audit_failure_restores_original(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'RENEWAL_ROOT',pathlib.Path(tmp)):
            plane.save('settings.json',{'domain':'vpn.example.org'});certificate=pathlib.Path(tmp)/'vpn.example.org.conf';original='[renewalparams]\nautorenew = True\n';certificate.write_text(original)
            with patch.object(plane,'audit',side_effect=ValueError('audit failed')):
                with self.assertRaisesRegex(ValueError,'audit failed'):plane.rpc('toggleCertAutoRenew',['vpn.example.org'])
            self.assertEqual(certificate.read_text(),original)
    def test_manual_certificate_renewal_overrides_disabled_policy_for_single_certificate(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'certificates',return_value=[{'id':'vpn.example.org','domain':'vpn.example.org','status':'Healthy','renewalState':'manual'}]),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{'domain':'vpn.example.org'})
            plane.rpc('renewCertificate',['vpn.example.org'])
            cmd.assert_called_once_with(['certbot','renew','--cert-name','vpn.example.org','--non-interactive','--force-renewal'])
    def test_direct_ssh_toggle_changes_only_dedicated_bind_address(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{'selectedProtocolIds':['ssh-direct','ssh-tls']});config=pathlib.Path(tmp)/'sshd_config';config.write_text('Port 2222\nListenAddress 0.0.0.0\nAllowGroups sorna-vpn\n')
            plane.rpc('toggleProtocol',['ssh-direct'])
            self.assertIn('ListenAddress 127.0.0.1',config.read_text());self.assertEqual(plane.load('settings.json')['disabledProtocolIds'],['ssh-direct'])
            plane.rpc('toggleProtocol',['ssh-direct']);self.assertIn('ListenAddress 0.0.0.0',config.read_text())
            self.assertTrue(all(call.args[0][-1]=='sorna-sshd' for call in cmd.call_args_list if call.args[0][0]=='systemctl'))
    def test_direct_ssh_invalid_candidate_does_not_restart_service(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',side_effect=ValueError('invalid ssh config')) as cmd:
            plane.save('settings.json',{'selectedProtocolIds':['ssh-direct']});config=pathlib.Path(tmp)/'sshd_config';original='ListenAddress 0.0.0.0\n';config.write_text(original)
            with self.assertRaisesRegex(ValueError,'invalid ssh config'):plane.rpc('toggleProtocol',['ssh-direct'])
            self.assertEqual(config.read_text(),original);self.assertEqual(cmd.call_count,1)
    def test_direct_ssh_restart_failure_restores_listener_and_protocol_state(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',side_effect=['',ValueError('restart failed'),'','']):
            previous={'selectedProtocolIds':['ssh-direct']};plane.save('settings.json',previous);config=pathlib.Path(tmp)/'sshd_config';original='ListenAddress 0.0.0.0\n';config.write_text(original)
            with self.assertRaisesRegex(ValueError,'restart failed'):plane.rpc('toggleProtocol',['ssh-direct'])
            self.assertEqual(config.read_text(),original);self.assertEqual(plane.load('settings.json'),previous)
    def test_balancer_apply_compiles_strategies_and_enables_required_observation(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command'):
            plane.save('settings.json',{});plane.save('xray.json',{'outbounds':[{'tag':'proxy-one','protocol':'freedom'},{'tag':'direct','protocol':'freedom'}]})
            balancers=[{'id':strategy,'tag':strategy,'enabled':True,'strategy':strategy,'selector':['proxy-*'],'fallbackTag':'direct'} for strategy in ['random','roundRobin','leastPing','leastLoad']]
            plane.rpc('applyRoutingRules',[[{'id':'r','enabled':True,'action':'BALANCER','targetBalancerTag':'leastPing','conditions':{'network':'any'}}],None,balancers])
            cfg=plane.load('xray.json');self.assertEqual(cfg['routing']['rules'][0]['balancerTag'],'leastPing')
            self.assertEqual([b['strategy']['type'] for b in cfg['routing']['balancers']],['random','roundRobin','leastPing','leastLoad'])
            self.assertEqual(cfg['burstObservatory']['subjectSelector'],['proxy-one']);self.assertEqual(plane.rpc('getRoutingState',[])['balancerDefinitions'],balancers)
            self.assertNotIn('observatory',cfg)
            self.assertEqual(cfg['burstObservatory']['pingConfig']['sampling'],2)
    def test_balancer_invalid_fallback_is_rejected_without_service_mutation(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{});cfg={'outbounds':[{'tag':'proxy'}]};plane.save('xray.json',cfg)
            with self.assertRaisesRegex(ValueError,'fallback'):plane.rpc('applyRoutingRules',[[],None,[{'tag':'bal','enabled':True,'strategy':'random','selector':['proxy'],'fallbackTag':'missing'}]])
            cmd.assert_not_called();self.assertEqual(plane.load('xray.json'),cfg)
    def test_outbound_apply_compiles_endpoint_and_preserves_imported_authentication(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command'):
            plane.save('settings.json',{});plane.save('xray.json',{'inbounds':[{'tag':'installed'}],'outbounds':[{'tag':'direct'}]})
            definitions=[{'id':'proxy','name':'Actual proxy','tag':'proxy','protocol':'socks','enabled':True,'serverAddress':'proxy.example.org','serverPort':1080,'settings':{'servers':[{'users':[{'user':'user','pass':'password'}]}]}}]
            plane.rpc('applyRoutingRules',[[{'id':'route','enabled':True,'action':'OUTBOUND','targetOutboundTag':'proxy','conditions':{'network':'tcp'}}],definitions])
            cfg=plane.load('xray.json');self.assertEqual(cfg['inbounds'],[{'tag':'installed'}])
            self.assertEqual(cfg['outbounds'][0]['settings']['servers'][0],{'address':'proxy.example.org','port':1080,'users':[{'user':'user','pass':'password'}]})
            self.assertEqual(plane.rpc('getRoutingState',[])['outboundDefinitions'],definitions)
    def test_outbound_missing_authentication_is_rejected_before_server_mutation(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{});cfg={'outbounds':[{'tag':'direct'}]};plane.save('xray.json',cfg)
            with self.assertRaisesRegex(ValueError,'authentication settings'):plane.rpc('applyRoutingRules',[[],[{'tag':'proxy','protocol':'vless','enabled':True,'serverAddress':'proxy.example.org','serverPort':443}]])
            cmd.assert_not_called();self.assertEqual(plane.load('xray.json'),cfg)
    def test_outbound_service_failure_restores_previous_outbounds_and_metadata(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',side_effect=['',ValueError('failed'),'','']):
            plane.save('settings.json',{});cfg={'outbounds':[{'tag':'direct','protocol':'freedom'}]};plane.save('xray.json',cfg)
            with self.assertRaisesRegex(ValueError,'failed'):plane.rpc('applyRoutingRules',[[],[{'tag':'block','protocol':'blackhole','enabled':True}]])
            self.assertEqual(plane.load('xray.json'),cfg);self.assertIsNone(plane.load('outbound-state.json'))
    def test_xray_reinstall_preserves_installed_routing_and_listener_edits(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(provision,'ROOT',pathlib.Path(tmp)),patch.object(provision,'write') as write,patch.object(provision,'xray_config') as generate,patch.object(provision,'run') as run,patch.object(provision,'unit'):
            cfg={'inbounds':[{'tag':'edited','sniffing':{'enabled':False}}],'routing':{'rules':[{'domain':['full:example.org'],'outboundTag':'block'}]},'outbounds':[{'tag':'block','protocol':'blackhole'}]}
            (pathlib.Path(tmp)/'settings.json').write_text('{}');config=pathlib.Path(tmp)/'xray.json';config.write_text(json.dumps(cfg));before=config.read_bytes()
            provision.configure_xray({'mainServer':{'sshPort':22},'webPanel':{'port':8443},'ports':{}})
            generate.assert_not_called()
            updated=json.loads(config.read_text())
            self.assertEqual(updated['inbounds'],cfg['inbounds'])
            self.assertEqual(updated['routing']['rules'][0],cfg['routing']['rules'][0])
            self.assertEqual(updated['outbounds'],cfg['outbounds'])
            self.assertIn('StatsService',updated['api']['services'])
            self.assertTrue(any(call.args[0][:4]==['/usr/local/bin/xray','run','-test','-config'] and call.args[0][4]!=str(config) for call in run.call_args_list))
    def test_routing_domain_aliases_and_any_network_compile_to_xray_semantics(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command'):
            plane.save('settings.json',{});plane.save('xray.json',{'outbounds':[{'tag':'block'}]})
            plane.rpc('applyRoutingRules',[[{'id':'aliases','enabled':True,'action':'BLOCK','conditions':{'domains':['suffix:.ir','exact:example.org'],'network':'any'}}]])
            rule=plane.load('xray.json')['routing']['rules'][0]
            self.assertEqual(rule['domain'],['regexp:\\.ir$','full:example.org']);self.assertEqual(rule['network'],'tcp,udp')
    def test_routing_apply_preserves_other_configuration_and_disabled_drafts(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{});cfg={'inbounds':[{'tag':'unchanged'}],'outbounds':[{'tag':'direct','protocol':'freedom'},{'tag':'block','protocol':'blackhole'}],'routing':{'domainStrategy':'AsIs','rules':[]}};plane.save('xray.json',cfg)
            rows=[{'id':'rule1','enabled':True,'action':'BLOCK','conditions':{'domains':['full:example.org']}},{'id':'rule2','enabled':False,'action':'DIRECT','conditions':{'ips':['10.0.0.0/8']}}]
            self.assertTrue(plane.rpc('applyRoutingRules',[rows])['success'])
            updated=plane.load('xray.json');self.assertEqual(updated['inbounds'],cfg['inbounds']);self.assertEqual(updated['outbounds'],cfg['outbounds'])
            self.assertEqual(updated['routing']['rules'],[{'type':'field','domain':['full:example.org'],'outboundTag':'block'},{'type':'field','network':'tcp,udp','outboundTag':'direct','ruleTag':'sorna-default'}])
            self.assertEqual(plane.rpc('getRoutes',[]),rows)
            self.assertEqual(cmd.call_args_list[0].args[0][:3],['/usr/local/bin/xray','run','-test'])
    def test_invalid_routing_candidate_does_not_restart_running_service(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',side_effect=ValueError('invalid candidate')) as cmd:
            plane.save('settings.json',{});cfg={'outbounds':[{'tag':'direct'}]};plane.save('xray.json',cfg)
            with self.assertRaisesRegex(ValueError,'invalid candidate'):plane.rpc('applyRoutingRules',[[{'id':'a','enabled':True,'action':'DIRECT','conditions':{'domains':['bad']}}]])
            self.assertEqual(cmd.call_count,1);self.assertEqual(plane.load('xray.json'),cfg)
    def test_routing_restart_failure_restores_previous_config(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',side_effect=['',ValueError('restart failed'),'','']):
            plane.save('settings.json',{});cfg={'outbounds':[{'tag':'direct'}],'routing':{'rules':[]}};plane.save('xray.json',cfg)
            with self.assertRaisesRegex(ValueError,'restart failed'):plane.rpc('applyRoutingRules',[[{'id':'a','enabled':True,'action':'DIRECT','conditions':{'domains':['full:example.org']}}]])
            self.assertEqual(plane.load('xray.json'),cfg);self.assertIsNone(plane.load('routing-state.json'))
    def test_routes_read_actual_xray_order_and_conditions_without_mutation(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{})
            plane.save('xray.json',{'routing':{'rules':[{'type':'field','ip':['geoip:private'],'outboundTag':'block'},{'type':'field','domain':['full:example.org'],'network':'tcp','outboundTag':'direct'}]}})
            before=(pathlib.Path(tmp)/'xray.json').read_bytes();routes=plane.rpc('getRoutes',[])
            self.assertEqual([r['action'] for r in routes],['BLOCK','DIRECT'])
            self.assertEqual(routes[0]['conditions'],{'ips':['geoip:private']});self.assertEqual(routes[1]['priority'],2)
            cmd.assert_not_called();self.assertEqual((pathlib.Path(tmp)/'xray.json').read_bytes(),before)
    def test_tls_ssh_toggle_targets_wrapper_only_and_retains_management_ssh(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{'selectedProtocolIds':['ssh-direct','ssh-tls']})
            plane.rpc('toggleProtocol',['ssh-tls']);plane.rpc('toggleProtocol',['ssh-tls'])
            self.assertEqual([c.args[0] for c in cmd.call_args_list if c.args[0][0]=='systemctl'],[['systemctl','disable','--now','sorna-stunnel'],['systemctl','enable','--now','sorna-stunnel'],['systemctl','is-active','--quiet','sorna-stunnel']])
            self.assertEqual(plane.load('settings.json')['disabledProtocolIds'],[])
    def test_disabled_unit_is_written_without_starting_on_reinstall(self):
        with patch.object(provision,'write'),patch.object(provision,'run') as run:
            provision.unit('sorna-stunnel','/usr/bin/stunnel4 /etc/sorna/stunnel.conf','TLS',enabled=False)
        self.assertEqual([c.args[0] for c in run.call_args_list],[['systemctl','daemon-reload'],['systemctl','disable','--now','sorna-stunnel']])
    def test_wireguard_profile_creation_uses_saved_server_key_when_interface_is_disabled(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',side_effect=['client-private','client-public','client-psk','server-public']) as cmd:
            plane.save('settings.json',{'selectedProtocolIds':['wireguard'],'disabledProtocolIds':['wireguard'],'host':'vpn.example.org','domain':'','panelPort':8443,'ports':{'wireguard':51820},'dns':{'primaryDns':'127.0.0.53','secondaryDns':'9.9.9.9'}})
            (pathlib.Path(tmp)/'wireguard-private.key').write_text('saved-server-private\n')
            profile=plane.client_model({'name':'offline peer','protocols':['WIREGUARD']})
            self.assertIn('PublicKey = server-public',profile['wireguardConfig'])
            self.assertIn('Endpoint = vpn.example.org:51820',profile['wireguardConfig'])
            self.assertIn('DNS = 9.9.9.9\n',profile['wireguardConfig']);self.assertNotIn('127.0.0.53',profile['wireguardConfig'])
            self.assertEqual(cmd.call_args_list[-1].args,(['wg','pubkey'],'saved-server-private\n'))
            self.assertFalse(any(c.args[0][:2]==['wg','show'] for c in cmd.call_args_list))
    def test_wireguard_recovery_failure_reports_error_and_still_restores_settings(self):
        self.wg_active=False;self.wg_enabled=False
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane.subprocess,'run',side_effect=self.wireguard_status),patch.object(plane,'command',side_effect=[ValueError('inactive'),ValueError('recovery failed')]):
            previous={'selectedProtocolIds':['wireguard'],'disabledProtocolIds':['wireguard']};plane.save('settings.json',previous)
            with self.assertRaisesRegex(ValueError,'WireGuard service change failed; recovery incomplete: recovery failed'):plane.rpc('toggleProtocol',['wireguard'])
            self.assertEqual(plane.load('settings.json'),previous)
            self.assertTrue((plane.ROOT/'wireguard-service-change.json').exists())
    def test_wireguard_audit_write_failure_rolls_back_service_and_state(self):
        self.wg_active=True;self.wg_enabled=True
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane.subprocess,'run',side_effect=self.wireguard_status),patch.object(plane,'command',side_effect=self.wireguard_command) as cmd,patch.object(plane,'audit',side_effect=OSError('disk full')):
            previous={'selectedProtocolIds':['wireguard']};plane.save('settings.json',previous)
            with self.assertRaisesRegex(OSError,'disk full'):plane.rpc('toggleProtocol',['wireguard'])
            self.assertEqual(plane.load('settings.json'),previous)
            self.assertEqual(cmd.call_args_list[-2].args[0],['systemctl','enable','wg-quick@sorna0'])
            self.assertEqual(cmd.call_args_list[-1].args[0],['systemctl','start','wg-quick@sorna0'])
            self.assertTrue(self.wg_active);self.assertTrue(self.wg_enabled)
            self.assertFalse((plane.ROOT/'wireguard-service-change.json').exists())
    def test_reinstall_health_does_not_require_disabled_wireguard_running(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(provision,'ROOT',pathlib.Path(tmp)),patch.object(provision,'run') as run,patch.object(provision.socket,'create_connection'),patch.object(provision.urllib.request,'urlopen') as url:
            (pathlib.Path(tmp)/'settings.json').write_text(json.dumps({'disabledProtocolIds':['wireguard']}))
            url.return_value.__enter__.return_value.status=200
            provision.health({'selectedProtocolIds':['wireguard'],'ports':{'wireguard':51820},'webPanel':{'port':8443}})
            self.assertNotIn(['systemctl','is-active','--quiet','wg-quick@sorna0'],[call.args[0] for call in run.call_args_list])
    def test_wireguard_toggle_controls_owned_unit_and_persists_state(self):
        self.wg_active=True;self.wg_enabled=True
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane.subprocess,'run',side_effect=self.wireguard_status),patch.object(plane,'command',side_effect=self.wireguard_command) as cmd:
            plane.save('settings.json',{'selectedProtocolIds':['wireguard']})
            plane.rpc('toggleProtocol',['wireguard'])
            self.assertEqual(plane.load('settings.json')['disabledProtocolIds'],['wireguard'])
            cmd.assert_called_once_with(['systemctl','disable','--now','wg-quick@sorna0'])
            plane.rpc('toggleProtocol',['wireguard'])
            self.assertEqual(plane.load('settings.json')['disabledProtocolIds'],[])
            cmd.assert_any_call(['systemctl','enable','--now','wg-quick@sorna0'])
            self.assertTrue(self.wg_active);self.assertTrue(self.wg_enabled)
    def test_wireguard_enable_failure_restores_disabled_state(self):
        self.wg_active=False;self.wg_enabled=False
        def fail_start(args):
            self.wireguard_command(args)
            if '--now' in args:self.wg_active=False
            return ''
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane.subprocess,'run',side_effect=self.wireguard_status),patch.object(plane,'command',side_effect=fail_start) as cmd:
            previous={'selectedProtocolIds':['wireguard'],'disabledProtocolIds':['wireguard']};plane.save('settings.json',previous)
            with self.assertRaisesRegex(ValueError,'state readback mismatch'):plane.rpc('toggleProtocol',['wireguard'])
            self.assertEqual(plane.load('settings.json'),previous)
            self.assertEqual(cmd.call_args_list[-1].args[0],['systemctl','stop','wg-quick@sorna0'])
            self.assertFalse(self.wg_active);self.assertFalse(self.wg_enabled)
            self.assertFalse((plane.ROOT/'wireguard-service-change.json').exists())
    def test_plain_dns_disables_only_managed_encrypted_proxy_after_resolution_succeeds(self):
        with patch.object(provision,'write'),patch.object(provision,'run') as run,patch.object(provision.pathlib.Path,'exists',return_value=True):
            provision.dns_impl({'dns':{'preset':'custom','primaryDns':'1.1.1.1','secondaryDns':'','customServers':[],'enableDoh':False,'enableDot':False}})
        calls=[c.args[0] for c in run.call_args_list]
        self.assertEqual(calls,[['systemctl','restart','systemd-resolved'],['resolvectl','query','github.com'],['systemctl','disable','--now','sorna-dnsproxy']])
    def test_dns_read_returns_saved_resolvers_and_checks_encrypted_proxy_without_fake_latency(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane.subprocess,'run',side_effect=[type('Result',(),{'returncode':0})(),type('Result',(),{'returncode':3})()]) as run:
            plane.save('settings.json',{'dns':{'preset':'custom','primaryDns':'1.1.1.1','secondaryDns':'','customServers':[],'enableDoh':True,'enableDot':False,'dohUrl':'https://cloudflare-dns.com/dns-query','lastTestedLatencyMs':12}})
            result=plane.rpc('getGlobalDns',[])
            self.assertEqual(result['primaryDns'],'1.1.1.1');self.assertEqual(result['status'],'degraded')
            self.assertNotIn('lastTestedLatencyMs',result)
            self.assertEqual([c.args[0] for c in run.call_args_list],[['systemctl','is-active','--quiet','systemd-resolved'],['systemctl','is-active','--quiet','sorna-dnsproxy']])
    def test_dns_read_without_saved_configuration_uses_system_and_does_not_claim_resolution_test(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane.subprocess,'run',return_value=type('Result',(),{'returncode':0})()) as run:
            plane.save('settings.json',{})
            result=plane.rpc('getGlobalDns',[])
            self.assertEqual(result['preset'],'system');self.assertEqual(result['status'],'untested');self.assertEqual(result['primaryDns'],'')
            self.assertEqual(run.call_count,1)
    def test_service_health_checks_all_installed_protocols_and_encrypted_dns_without_mutations(self):
        checked=[]
        def status(args,**kwargs):
            checked.append(args)
            return type('Result',(),{'returncode':3 if args[-1]=='wg-quick@sorna0' else 0})()
        with patch.object(plane.subprocess,'run',side_effect=status):
            result=plane.service_health({'selectedProtocolIds':['vless-reality','wireguard','ssh-tls'],'dns':{'preset':'cloudflare','enableDoh':True}})
        self.assertFalse(result['wg-quick@sorna0']);self.assertTrue(result['sorna-sshd'])
        self.assertIn('sorna-stunnel',result);self.assertIn('sorna-dnsproxy',result)
        self.assertTrue(all(call[:3]==['systemctl','is-active','--quiet'] for call in checked))
        self.assertEqual(len(checked),len(result))
    def test_service_health_excludes_uninstalled_services_and_plain_dns_proxy(self):
        with patch.object(plane.subprocess,'run',return_value=type('Result',(),{'returncode':0})()):
            result=plane.service_health({'selectedProtocolIds':[],'dns':{'preset':'system','enableDoh':True}})
        self.assertEqual(set(result),{'nginx','sorna-agent','systemd-resolved'})
    def test_password_setup_failure_removes_only_the_newly_created_ssh_account(self):
        client={'id':'new','sshUsername':'sv123456abcdef','sshPassword':'secret'}
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'client_model',return_value=client),patch.object(plane,'verify_created_ssh_user',return_value=True),patch.object(plane,'apply_clients') as apply,patch.object(plane,'set_ssh_account_enabled') as disable,patch.object(plane,'command',side_effect=['',ValueError('password setup failed'),'']) as cmd:
            plane.save('settings.json',{});plane.save('clients.json',[])
            with self.assertRaisesRegex(ValueError,'password setup'):plane.rpc('createClient',[{}])
            disable.assert_called_once_with(client['sshUsername'],False)
            self.assertEqual(cmd.call_args_list[-1].args[0],['userdel',client['sshUsername']])
            apply.assert_not_called();self.assertEqual(plane.load('clients.json'),[])
    def test_account_name_collision_does_not_delete_or_lock_existing_user(self):
        client={'id':'new','sshUsername':'sv123456abcdef','sshPassword':'secret'}
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'client_model',return_value=client),patch.object(plane,'verify_created_ssh_user',return_value=True),patch.object(plane,'apply_clients') as apply,patch.object(plane,'set_ssh_account_enabled') as disable,patch.object(plane,'command',side_effect=ValueError('user already exists')) as cmd:
            plane.save('settings.json',{});plane.save('clients.json',[])
            with self.assertRaisesRegex(ValueError,'already exists'):plane.rpc('createClient',[{}])
            self.assertEqual(cmd.call_count,1);disable.assert_not_called();apply.assert_not_called()
    def test_failed_client_apply_restores_previous_clients_and_removes_new_ssh_user(self):
        client={'id':'new','sshUsername':'sv123456abcdef','sshPassword':'secret'};old=[{'id':'existing'}]
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'client_model',return_value=client),patch.object(plane,'verify_created_ssh_user',return_value=True),patch.object(plane,'apply_clients',side_effect=[ValueError('apply failed'),None]) as apply,patch.object(plane,'set_ssh_account_enabled'),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{});plane.save('clients.json',old)
            with self.assertRaisesRegex(ValueError,'apply failed'):plane.rpc('createClient',[{}])
            self.assertEqual(apply.call_args_list[0].args[0],old+[client]);self.assertEqual(apply.call_args_list[1].args[0],old)
            self.assertEqual(plane.load('clients.json'),old);self.assertEqual(cmd.call_args_list[-1].args[0],['userdel',client['sshUsername']])
    def test_incomplete_client_recovery_is_reported_as_failure(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'client_model',return_value={'id':'new'}),patch.object(plane,'apply_clients',side_effect=ValueError('service unavailable')):
            plane.save('settings.json',{});plane.save('clients.json',[])
            with self.assertRaisesRegex(ValueError,'incomplete recovery: service rollback'):plane.rpc('createClient',[{}])
            self.assertEqual(plane.load('clients.json'),[])
    def test_ssh_service_restart_validates_dedicated_config_and_never_restarts_admin_sshd(self):
        with patch.object(plane,'command') as cmd,patch.object(plane,'audit'):
            plane.restart_vpn_services({'selectedProtocolIds':['ssh-tls']},'ssh')
            self.assertEqual(cmd.call_args_list[0].args[0][:3],['/usr/sbin/sshd','-t','-f'])
            restarts=[call.args[0] for call in cmd.call_args_list if call.args[0][:2]==['systemctl','restart']]
            self.assertEqual(restarts,[['systemctl','restart','sorna-sshd'],['systemctl','restart','sorna-sshd-tls'],['systemctl','restart','sorna-stunnel']])
    def test_invalid_xray_config_prevents_all_service_restarts(self):
        with patch.object(plane,'command',side_effect=ValueError('Invalid Xray configuration')) as cmd:
            with self.assertRaisesRegex(ValueError,'Invalid'):plane.restart_vpn_services({'selectedProtocolIds':['vless-reality','wireguard','ssh-direct']})
            self.assertEqual(cmd.call_count,1)
    def test_session_termination_checks_pid_owner_and_process_title(self):
        username='sv123456abcdef';sessions={'activeSessions':[{'id':'123','username':username}]}
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'PROC_ROOT',pathlib.Path(tmp)),patch.object(plane,'verify_managed_ssh_identity',return_value=True),patch.object(plane,'ssh_inventory',return_value=sessions),patch.object(plane,'command',return_value='1001'),patch.object(plane.os,'pidfd_open',return_value=4321,create=True),patch.object(plane.signal,'pidfd_send_signal',create=True) as kill,patch.object(plane.os,'close') as close,patch.object(plane,'audit'):
            process=plane.PROC_ROOT/'123';process.mkdir();(process/'status').write_text('Uid:\t1001\t1001\t1001\t1001\n');(process/'cmdline').write_bytes(('sshd: '+username+'@notty\0').encode())
            self.assertTrue(plane.terminate_ssh_session('123',{},[{'sshUsername':'sv123456abcdef'}]))
            kill.assert_called_once_with(4321,plane.signal.SIGTERM)
            close.assert_called_once_with(4321)
            kill.reset_mock();(process/'status').write_text('Uid:\t0\t0\t0\t0\n')
            with self.assertRaisesRegex(ValueError,'ownership'):plane.terminate_ssh_session('123',{},[{'sshUsername':'sv123456abcdef'}])
            kill.assert_not_called()
            self.assertEqual(close.call_count,2)
    def test_admin_uid_and_unmanaged_session_cannot_be_terminated(self):
        with patch.object(plane,'verify_managed_ssh_identity',return_value=True),patch.object(plane,'ssh_inventory',return_value={'activeSessions':[{'id':'123','username':'sv123456abcdef'}]}),patch.object(plane,'command',return_value='0'),patch.object(plane.signal,'pidfd_send_signal',create=True) as kill:
            with self.assertRaisesRegex(ValueError,'Administrative'):plane.terminate_ssh_session('123',{},[{'sshUsername':'sv123456abcdef'}])
            kill.assert_not_called()
    def test_expired_client_cannot_be_reenabled_or_unlocked(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            plane.save('settings.json',{})
            plane.save('clients.json',[{'id':'expired','status':'EXPIRED','expiresAt':'2020-01-01T00:00:00Z','sshUsername':'sv123456abcdef'}])
            with patch.object(plane,'command') as cmd,patch.object(plane,'apply_clients') as apply:
                with self.assertRaisesRegex(ValueError,'expired'):plane.rpc('updateClientStatus',['expired','ACTIVE'])
                cmd.assert_not_called();apply.assert_not_called()
            self.assertEqual(plane.load('clients.json')[0]['status'],'EXPIRED')
    def test_disabling_ssh_expires_account_and_terminates_only_managed_user_sessions(self):
        username='sv123456abcdef'
        with patch.object(plane,'command') as cmd,patch.object(plane.subprocess,'run',return_value=type('Result',(),{'returncode':1})()) as run:
            plane.set_ssh_account_enabled(username,False)
            cmd.assert_called_once_with(['usermod','--lock','--expiredate','1',username])
            self.assertEqual(run.call_args.args[0],['pkill','-TERM','-u',username])
    def test_ssh_account_control_rejects_admin_accounts_without_commands(self):
        with patch.object(plane,'command') as cmd,patch.object(plane.subprocess,'run') as run:
            with self.assertRaisesRegex(ValueError,'managed'):plane.set_ssh_account_enabled('root',False)
            cmd.assert_not_called();run.assert_not_called()
    def test_reenabling_ssh_clears_account_expiry_without_killing_sessions(self):
        with patch.object(plane,'command') as cmd,patch.object(plane.subprocess,'run') as run:
            plane.set_ssh_account_enabled('sv123456abcdef',True)
            cmd.assert_called_once_with(['usermod','--unlock','--expiredate','','sv123456abcdef'])
            run.assert_not_called()
    def test_tls_only_ssh_uses_loopback_backing_listener_and_tls_profile_port(self):
        draft={'ports':{'ssh-direct':2222,'ssh-tls':4443},'selectedProtocolIds':['ssh-tls'],'webPanel':{'domain':'vpn.example.org','port':8443},'mainServer':{'sshPort':22}}
        with tempfile.TemporaryDirectory() as tmp,patch.object(provision,'ROOT',pathlib.Path(tmp)),patch.object(provision,'write',side_effect=lambda file,text,*args:pathlib.Path(file).write_text(text,encoding='utf-8')) as writer,patch.object(provision,'run'),patch.object(provision,'unit'),patch.object(provision.pathlib.Path,'mkdir'):
            provision.ssh_service(draft)
            self.assertIn('ListenAddress 127.0.0.1',writer.call_args_list[0].args[1])
        settings={'selectedProtocolIds':['ssh-tls'],'ports':draft['ports'],'domain':'vpn.example.org','host':'1.2.3.4','panelPort':443,'panelTls':True}
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command',return_value=''):
            plane.save('settings.json',settings);plane.save('clients.json',[])
            client=plane.client_model({'name':'TLS user','protocols':['ssh-tls']})
        self.assertEqual(client['sshPort'],4443);self.assertEqual(client['sshTransport'],'tls')
        self.assertEqual(client['sshSni'],'vpn.example.org')
    def test_uninstalled_ssh_has_no_example_users_or_listeners(self):
        with patch.object(plane,'command') as cmd:
            inventory=plane.ssh_inventory({},[])
            self.assertEqual(inventory['users'],[]);self.assertEqual(inventory['inboundListeners'],[])
            self.assertEqual(inventory['dropbearPort'],0);cmd.assert_not_called()
    def test_ssh_inventory_reports_only_managed_users_and_actual_session_pids(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            (plane.ROOT/'sshd_config').write_text('Port 2223\nListenAddress 0.0.0.0\nPasswordAuthentication yes\nPubkeyAuthentication yes\n')
            client={'id':'cli-real','sshUsername':'svreal','sshPassword':'real-password','status':'ACTIVE','protocolIds':['ssh-direct']}
            sockets='ESTAB 0 0 1.1.1.1:2223 2.2.2.2:40000 users:(("sshd",pid=123,fd=4))'
            processes='123 60 sshd: svreal@notty\n124 30 sshd: admin@pts/0\n125 60 sshd: svreal [priv]'
            with patch.object(plane.subprocess,'run',return_value=type('Result',(),{'returncode':0})()),patch.object(plane,'command',side_effect=[sockets,processes]):
                inventory=plane.ssh_inventory({'selectedProtocolIds':['ssh-direct'],'ports':{'ssh-direct':2223}},[client])
            self.assertEqual(inventory['opensshPort'],2223);self.assertEqual(inventory['dropbearPort'],0)
            self.assertEqual(inventory['users'][0]['username'],'svreal')
            self.assertEqual(len(inventory['activeSessions']),1)
            self.assertEqual(inventory['activeSessions'][0]['clientIp'],'2.2.2.2')
            self.assertEqual(inventory['activeSessions'][0]['pid'],123)
    def test_uninstalled_wireguard_has_no_example_interfaces_or_keys(self):
        with patch.object(plane,'command') as cmd:
            inventory=plane.wireguard_inventory({},[])
            self.assertFalse(inventory['enabled']);self.assertEqual(inventory['inboundListeners'],[])
            self.assertEqual(inventory['publicKey'],'');cmd.assert_not_called()
    def test_wireguard_inventory_uses_real_dump_counters_and_handshake(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=pathlib.Path(tmp)/'wg.conf';path.write_text('[Interface]\nPrivateKey = server-private\nAddress = 10.77.0.1/24\nListenPort = 51821\n')
            dump='server-private\tserver-public\t51821\toff\nclient-public\tpsk\t1.2.3.4:40000\t10.77.0.2/32\t1700000000\t1234\t5678\t25'
            client={'id':'cli-real','name':'Actual client','wgPublicKey':'client-public','wgPrivateKey':'client-private','wgPresharedKey':'psk','wgAllowedIps':'10.77.0.2/32','status':'ACTIVE','wireguardConfig':'exact server-generated profile'}
            mtu=pathlib.Path(tmp)/'class/net/sorna0/mtu';mtu.parent.mkdir(parents=True);mtu.write_text('1380\n')
            with patch.object(plane,'SYS_ROOT',pathlib.Path(tmp)),patch.object(plane,'WG_CONFIG',path),patch.object(plane,'command',return_value=dump),patch.object(plane.subprocess,'run',return_value=type('Result',(),{'returncode':0})()),patch.object(plane.time,'time',return_value=1700000020):
                inventory=plane.wireguard_inventory({'selectedProtocolIds':['wireguard'],'ports':{'wireguard':51821}},[client])
                self.assertEqual(inventory['mtu'],1380);self.assertEqual(inventory['inboundListeners'][0]['mtu'],1380)
                mtu.unlink()
                with self.assertRaisesRegex(ValueError,'MTU could not be read'):plane.wireguard_inventory({'selectedProtocolIds':['wireguard'],'ports':{'wireguard':51821}},[client])
            self.assertEqual(inventory['publicKey'],'server-public');self.assertEqual(inventory['listenPort'],51821)
            self.assertEqual(inventory['peers'][0]['transferRx'],'1234 B')
            self.assertEqual(inventory['peers'][0]['clientConfig'],'exact server-generated profile')
            self.assertEqual(inventory['activeSessions'][0]['endpoint'],'1.2.3.4:40000')
            self.assertEqual(inventory['activeSessions'][0]['status'],'active')
    def test_subscription_origin_matches_plain_panel_and_ipv6_hosts(self):
        self.assertEqual(plane.panel_url({'panelTls':False,'host':'2001:db8::1','domain':'','panelPort':9000}),'http://[2001:db8::1]:9000')
        self.assertEqual(plane.panel_url({'panelTls':True,'host':'1.1.1.1','domain':'vpn.example.org','panelPort':443}),'https://vpn.example.org:443')
    def test_sniffing_apply_validates_configuration_and_preserves_managed_clients(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as cmd:
            settings={'selectedProtocolIds':['vless-reality']};plane.save('settings.json',settings)
            plane.save('xray.json',{'inbounds':[{'tag':'vless-reality','port':443,'protocol':'vless','settings':{'clients':[{'id':'kept-client'}]}}]})
            result=plane.rpc('applyXraySniffing',[[{'id':'vless-reality','enable':True,'sniffing':{'enabled':True,'destOverride':['tls'],'routeOnly':True}}],plane.xray_inbound_revision()])
            saved=plane.load('xray.json')['inbounds'][0]
            self.assertTrue(result['success']);self.assertEqual(saved['settings']['clients'][0]['id'],'kept-client')
            self.assertTrue(saved['sniffing']['routeOnly'])
            self.assertEqual(cmd.call_args_list[0].args[0][:3],['/usr/local/bin/xray','run','-test'])
    def test_sniffing_apply_failure_restores_all_previous_files(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            settings={'selectedProtocolIds':['vless-reality']};plane.save('settings.json',settings)
            original={'inbounds':[{'tag':'vless-reality','port':443,'protocol':'vless','settings':{'clients':[]}}]};plane.save('xray.json',original)
            with patch.object(plane,'command',side_effect=['','',ValueError('inactive'),'','','']):
                with self.assertRaisesRegex(ValueError,'inactive'):plane.rpc('applyXraySniffing',[[{'id':'vless-reality','enable':False,'sniffing':{'enabled':False}}],plane.xray_inbound_revision()])
            self.assertEqual(plane.load('xray.json'),original);self.assertEqual(plane.load('settings.json'),settings)
            self.assertFalse((plane.ROOT/'disabled-inbounds.json').exists())
    def test_sniffing_apply_rejects_invalid_destinations_before_any_command(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command') as cmd:
            plane.save('settings.json',{});plane.save('xray.json',{'inbounds':[{'tag':'vless-reality','settings':{'clients':[]}}]})
            with self.assertRaisesRegex(ValueError,'protocol'):plane.rpc('applyXraySniffing',[[{'id':'vless-reality','enable':True,'sniffing':{'destOverride':['shell']}}],plane.xray_inbound_revision()])
            cmd.assert_not_called()
    def test_certificate_domain_cannot_escape_trusted_directory(self):
        with self.assertRaisesRegex(ValueError,'domain'):plane.certificates({'domain':'../../etc/shadow'})
    def test_missing_certificate_is_reported_and_cannot_be_renewed(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane.pathlib.Path,'exists',return_value=False):
            self.assertEqual(plane.certificates({'domain':'vpn.example.org'})[0]['status'],'Missing')
            with patch.object(plane,'recover_wireguard_state'),patch.object(plane,'recover_standalone_creations'),patch.object(plane,'load',side_effect=[{'domain':'vpn.example.org'},[]]),patch.object(plane,'command') as cmd:
                with self.assertRaisesRegex(ValueError,'not found'):plane.rpc('renewCertificate',['vpn.example.org'])
                cmd.assert_not_called()
    def test_certificate_wrong_hostname_is_invalid(self):
        meta={'notBefore':'Jan  1 00:00:00 2026 GMT','notAfter':'Jan  1 00:00:00 2027 GMT','subjectAltName':(('DNS','other.example.org'),)}
        with patch.object(plane.pathlib.Path,'exists',return_value=True),patch.object(plane.ssl._ssl,'_test_decode_cert',return_value=meta),patch.object(plane.time,'time',return_value=1780000000):
            self.assertEqual(plane.certificates({'domain':'vpn.example.org'})[0]['status'],'Invalid')
    def test_atomic_writer_preserves_original_backup_and_private_permissions(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(provision,'ROOT',pathlib.Path(tmp)/'state'):
            file=pathlib.Path(tmp)/'settings';file.write_text('original')
            provision.write(file,'replacement')
            provision.write(file,'next')
            backup=provision.ROOT/'backups'/hashlib.sha256(str(file).encode()).hexdigest()/file.name
            self.assertEqual(backup.read_text(),'original')
            self.assertEqual(file.read_text(),'next')
    def test_tls_templates_use_effective_port_and_trusted_certificate_path(self):
        d={'selectedProtocolIds':['vless-ws-tls','trojan-tls'],'ports':{'vless-ws-tls':8444,'trojan-tls':2053},'webPanel':{'domain':'vpn.test.example'}}
        config=provision.xray_config(d)
        self.assertEqual(config['inbounds'][0]['port'],8444)
        self.assertEqual(config['inbounds'][0]['streamSettings']['security'],'tls')
        self.assertEqual(config['inbounds'][0]['settings']['clients'],[])
        self.assertEqual(config['routing']['rules'][0]['outboundTag'],'block')
    def test_release_download_rejects_untrusted_origin_without_network(self):
        with self.assertRaises(ValueError):provision.download('https://untrusted.example/xray.zip')
    def test_failed_dns_change_restores_the_previous_resolver_and_service(self):
        with tempfile.TemporaryDirectory() as tmp:
            resolver=pathlib.Path(tmp)/'resolved.conf';service=pathlib.Path(tmp)/'dnsproxy.service'
            resolver.write_text('original resolver');service.write_text('original service')
            def fail(_draft):
                resolver.write_text('bad resolver');service.write_text('bad service');raise RuntimeError('lookup failed')
            original_path=pathlib.Path
            def mapped(value):
                if str(value)=='/etc/systemd/resolved.conf.d/90-sorna.conf':return resolver
                if str(value)=='/etc/systemd/system/sorna-dnsproxy.service':return service
                return original_path(value)
            with patch.object(provision,'ROOT',original_path(tmp)),patch.object(provision.pathlib,'Path',side_effect=mapped),patch.object(provision,'dns_impl',side_effect=fail),patch.object(provision,'write',side_effect=lambda p,value,mode:p.write_text(value)),patch.object(provision.subprocess,'run',return_value=SimpleNamespace(returncode=1,stdout='disabled\n')),patch.object(provision,'run') as systemctl:
                with self.assertRaisesRegex(RuntimeError,'lookup failed'):provision.dns({'dns':{'preset':'system'}})
                self.assertEqual(resolver.read_text(),'original resolver');self.assertEqual(service.read_text(),'original service')
                systemctl.assert_any_call(['systemctl','restart','systemd-resolved'])
    def test_client_quota_is_rejected_instead_of_fake_enforcement(self):
        with patch.object(plane,'load',return_value={'selectedProtocolIds':['wireguard']}):
            with self.assertRaisesRegex(ValueError,'accounting.*unavailable'):
                plane.client_model({'protocols':['WIREGUARD'],'trafficLimitGb':10})
    def test_unknown_rpc_operation_never_runs_a_command(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'load',return_value={}),patch.object(plane,'command') as cmd:
            with self.assertRaisesRegex(ValueError,'Unsupported'):plane.rpc('shell',['reboot'])
            cmd.assert_not_called()
    def test_disabled_wireguard_clients_are_not_added_to_xray(self):
        config={'inbounds':[{'tag':'vless-reality','protocol':'vless','settings':{'clients':[]}}]}
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'collect_client_usage'),patch.object(plane,'apply_ssh_membership'),patch.object(plane,'command'):
            plane.save('xray.json',config);plane.save('settings.json',{});plane.save('clients.json',[])
            plane.apply_clients([{'id':'c1','status':'DISABLED','protocolIds':['vless-reality'],'uuid':'test'}])
            saved=json.loads((plane.ROOT/'xray.json').read_text())
            self.assertEqual(saved['inbounds'][0]['settings']['clients'],[])
    def test_xray_protocol_toggle_removes_and_restores_listener_without_losing_clients(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)),patch.object(plane,'command'):
            plane.save('settings.json',{'selectedProtocolIds':['vless-reality']})
            plane.save('clients.json',[{'id':'real-client','status':'ACTIVE','protocolIds':['vless-reality'],'uuid':'real-uuid'}])
            plane.save('xray.json',{'inbounds':[{'tag':'vless-reality','protocol':'vless','settings':{'clients':[]}}]})
            plane.rpc('toggleProtocol',['vless-reality'])
            self.assertEqual(plane.load('xray.json')['inbounds'],[])
            self.assertEqual(plane.load('disabled-inbounds.json')[0]['tag'],'vless-reality')
            plane.rpc('toggleProtocol',['vless-reality'])
            inbound=plane.load('xray.json')['inbounds'][0]
            self.assertEqual(inbound['settings']['clients'][0]['id'],'real-uuid')
            self.assertEqual(plane.load('disabled-inbounds.json'),[])
    def test_live_xray_inventory_reports_installed_configuration_and_service_failure(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            plane.save('settings.json',{'name':'Actual server','disabledProtocolIds':['trojan-tls']})
            plane.save('xray.json',{'inbounds':[{'tag':'vless-reality','port':1443,'protocol':'vless','settings':{'clients':[{'id':'actual-uuid','email':'actual-client'}]}}]})
            plane.save('disabled-inbounds.json',[{'tag':'trojan-tls','port':2053,'protocol':'trojan'}])
            with patch.object(plane.subprocess,'run',return_value=type('Result',(),{'returncode':3})()):
                rows=plane.rpc('getXrayInbounds',[])
            self.assertEqual(rows[0]['config']['port'],1443)
            self.assertEqual(rows[0]['config']['settings']['clients'][0]['id'],'actual-uuid')
            self.assertFalse(rows[0]['running']);self.assertTrue(rows[0]['enabled'])
            self.assertFalse(rows[1]['enabled']);self.assertEqual(rows[0]['serverName'],'Actual server')
    def test_failed_xray_restart_restores_previous_config_and_enabled_state(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            plane.save('settings.json',{'selectedProtocolIds':['vless-reality']})
            original={'inbounds':[{'tag':'vless-reality','protocol':'vless','settings':{'clients':[]}}]}
            plane.save('xray.json',original)
            with patch.object(plane,'command',side_effect=['',ValueError('restart failed'),'']):
                with self.assertRaisesRegex(ValueError,'restart failed'):plane.rpc('toggleProtocol',['vless-reality'])
            self.assertEqual(plane.load('xray.json'),original)
            self.assertNotIn('disabledProtocolIds',plane.load('settings.json'))

    def test_run_diagnostics_reports_honest_measurements_and_unavailable_protocols(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            plane.save('settings.json',{'selectedProtocolIds':['vless-reality'],'xrayInbounds':[{'tag':'vless-reality','port':443}]})
            with patch('socket.socket'),patch('socket.getaddrinfo') as mock_dns:
                mock_dns.return_value=[(2,1,6,'',('140.82.121.4',443))]
                res=plane.rpc('runDiagnostics',[])
                self.assertIn('items',res)
                self.assertIn('logs',res)
                self.assertIsInstance(res['timestamp'],int)
                wg=next(i for i in res['items'] if i['id']=='udp-wireguard')
                self.assertEqual(wg['status'],'unavailable')
                self.assertIn('not enabled',wg['explanation'])
                dns=next(i for i in res['items'] if i['id']=='dns-resolution')
                self.assertEqual(dns['status'],'pass')
                self.assertGreaterEqual(dns['latencyMs'],1)

    def test_run_diagnostics_captures_dns_and_socket_failures_honestly(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(plane,'ROOT',pathlib.Path(tmp)):
            plane.save('settings.json',{'selectedProtocolIds':['vless-reality','wireguard']})
            with patch('socket.getaddrinfo',side_effect=OSError('Name or service not known')),patch('socket.socket') as mock_sock:
                mock_sock.return_value.__enter__.return_value.connect.side_effect=ConnectionRefusedError('Connection refused')
                res=plane.rpc('runDiagnostics',[])
                dns=next(i for i in res['items'] if i['id']=='dns-resolution')
                self.assertEqual(dns['status'],'fail')
                self.assertIn('failed',dns['explanation'])
                tcp=next(i for i in res['items'] if i['id']=='tcp-inbound')
                self.assertEqual(tcp['status'],'fail')
                self.assertIn('Connection refused',tcp['explanation'])
                self.assertEqual(res['overallStatus'],'fail')

    def test_run_diagnostics_rejects_malformed_arguments(self):
        with self.assertRaisesRegex(ValueError,'accepts at most one options'):
            plane.rpc('runDiagnostics',[{},{}])

if __name__=='__main__':unittest.main()

