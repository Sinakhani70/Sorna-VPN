import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

remote=pathlib.Path(__file__).parents[1]/'remote'
sys.path.insert(0,str(remote))
try:
    spec=importlib.util.spec_from_file_location('tunnel_deploy',remote/'tunnel_deploy.py');deploy=importlib.util.module_from_spec(spec);spec.loader.exec_module(deploy)
    from tunnel_pki import generate_credentials
finally:sys.path.pop(0)

class TunnelDeploymentTests(unittest.TestCase):
    def test_changed_custom_target_rejected_before_credentials_or_generation(self):
        for rows in [[],[{'tag':'custom','protocol':'vless','port':18080}],[{'tag':'custom','protocol':'vmess','port':18081}],[{'tag':'custom','protocol':'vmess','port':18080}]*2]:
            with self.subTest(rows=rows),tempfile.TemporaryDirectory() as tmp,patch.object(deploy,'ROOT',pathlib.Path(tmp)/'tunnel'),patch.object(deploy,'install') as install,patch.object(deploy,'command') as command:
                (pathlib.Path(tmp)/'xray.json').write_text(json.dumps({'inbounds':rows}))
                with self.assertRaisesRegex(ValueError,'target changed'):
                    deploy.stage({'mode':'standard','side':'exit','entryHost':'192.0.2.1','exitHost':'192.0.2.2','relayPort':24443,'ports':{'custom':28080},'targetPorts':{'custom':18080},'protocolTypes':{'custom':'vmess'}})
                self.assertFalse(deploy.ROOT.exists());install.assert_not_called();command.assert_not_called()

    def test_restart_checks_current_generation_before_mutation_and_verifies_health(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(deploy,'ROOT',pathlib.Path(tmp)),patch.object(deploy,'UNIT',pathlib.Path(tmp)/'unit.service'),patch.object(deploy,'command') as command,patch.object(deploy,'health',return_value={'success':True}) as health:
            generation='generation-'+'a'*24;folder=deploy.ROOT/generation;folder.mkdir();(folder/'gost.json').write_text('{}');(folder/'metadata.json').write_text('{"mode":"standard","side":"exit"}')
            deploy.UNIT.write_text('Description=Sorna encrypted TCP/UDP tunnel')
            with patch.object(pathlib.Path,'is_symlink',return_value=True),patch.object(deploy.os,'readlink',return_value='generation-'+'b'*24):
                with self.assertRaisesRegex(ValueError,'generation has changed'):deploy.restart(generation)
                command.assert_not_called();health.assert_not_called()
            with patch.object(pathlib.Path,'is_symlink',return_value=True),patch.object(deploy.os,'readlink',return_value=generation):
                self.assertTrue(deploy.restart(generation)['success']);command.assert_called_once_with(['systemctl','restart','sorna-tunnel']);health.assert_called_once()
    def test_stale_recovery_cannot_change_a_newer_tunnel_or_firewall(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(deploy,'ROOT',pathlib.Path(tmp)),patch.object(deploy,'apply_firewall') as firewall,patch.object(deploy,'command') as command:
            generation='generation-'+'a'*24;folder=deploy.ROOT/generation;folder.mkdir()
            (folder/'activation.json').write_text(json.dumps({'previous':None,'firewallRules':[]}))
            with patch.object(pathlib.Path,'exists',return_value=False),patch.object(pathlib.Path,'is_symlink',return_value=True),patch.object(deploy.os,'readlink',return_value='generation-'+'b'*24):
                with self.assertRaisesRegex(ValueError,'newer tunnel generation'):deploy.restore(generation)
            firewall.assert_not_called();command.assert_not_called()
    def test_health_requires_actual_listening_ports_even_when_service_is_active(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(deploy,'ROOT',pathlib.Path(tmp)),patch.object(deploy,'command') as command:
            current=deploy.ROOT/'current';current.mkdir();(current/'metadata.json').write_text(json.dumps({'mode':'reverse','role':'server','side':'entry','relayPort':28443,'ports':{'wireguard':51820}}))
            def execute(args):
                if args[0]=='systemctl':return ''
                return 'LISTEN 0 128 0.0.0.0:28443 0.0.0.0:*' if args[-1]=='-ltn' else 'UNCONN 0 0 0.0.0.0:51820 0.0.0.0:*'
            command.side_effect=execute
            self.assertTrue(deploy.health()['listenersVerified']);self.assertFalse(deploy.health()['peerTlsVerified'])
            command.side_effect=lambda args:''
            with patch.object(deploy.time,'monotonic',side_effect=[0,11]):
                with self.assertRaisesRegex(ValueError,'listening ports'):deploy.health()
    def test_stage_verifies_real_credentials_without_starting_service(self):
        openssl='C:/Program Files/Git/usr/bin/openssl.exe'
        if not pathlib.Path(openssl).exists():self.skipTest('Local OpenSSL required')
        credentials=generate_credentials(openssl)['server']
        def execute(args):
            result=subprocess.run([openssl,*args[1:]],capture_output=True,text=True,timeout=30)
            if result.returncode:raise ValueError('Certificate verification failed')
            return result.stdout.strip()
        with tempfile.TemporaryDirectory() as tmp,patch.object(deploy,'ROOT',pathlib.Path(tmp)/'tunnel'),patch.object(deploy,'install') as install,patch.object(deploy,'command',side_effect=execute) as command:
            (pathlib.Path(tmp)/'xray.json').write_text(json.dumps({'inbounds':[{'tag':'custom-vmess','protocol':'vmess','port':18080}]}))
            result=deploy.stage({'mode':'standard','side':'exit','entryHost':'192.0.2.1','exitHost':'192.0.2.2','relayPort':28443,'ports':{'wireguard':51820,'custom-vmess':28080},'targetPorts':{'wireguard':51820,'custom-vmess':18080},'protocolTypes':{'custom-vmess':'vmess'},'credentials':credentials})
            folder=deploy.ROOT/result['generation'];self.assertEqual(result['role'],'server');self.assertTrue((folder/'gost.json').is_file());install.assert_called_once()
            self.assertTrue(all(call.args[0][0]=='openssl' for call in command.call_args_list))
            config=json.loads((folder/'gost.json').read_text());self.assertEqual(config['services'][0]['listener']['tls']['keyFile'],str(folder/'key.pem'))
            metadata=json.loads((folder/'metadata.json').read_text())
            self.assertEqual(metadata['protocolTypes'],{'custom-vmess':'vmess'})
            self.assertEqual(metadata['targetPorts']['custom-vmess'],18080)
    def test_failed_first_activation_restores_absent_pointer_and_unit(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(deploy,'ROOT',pathlib.Path(tmp)),patch.object(deploy,'UNIT',pathlib.Path(tmp)/'unit.service'),patch.object(deploy.subprocess,'run') as state,patch.object(deploy,'command') as command:
            state.return_value.returncode=3
            generation='generation-'+'a'*24;folder=deploy.ROOT/generation;folder.mkdir();(folder/'gost.json').write_text('{}');(folder/'metadata.json').write_text('{"firewallRules":[]}')
            def execute(args):
                if args[:2]==['systemctl','is-active']:raise ValueError('Service failed')
                return ''
            command.side_effect=execute
            # Windows cannot create the Linux symlink without extra privilege.
            with patch.object(deploy,'apply_firewall'),patch.object(deploy,'point_generation',side_effect=lambda value:(deploy.ROOT/'current').write_text(value)):
                with self.assertRaisesRegex(ValueError,'Service failed'):deploy.activate(generation)
            self.assertFalse((deploy.ROOT/'current').is_symlink());self.assertFalse(deploy.UNIT.exists());self.assertEqual(command.call_args.args[0],['systemctl','stop','sorna-tunnel'])
