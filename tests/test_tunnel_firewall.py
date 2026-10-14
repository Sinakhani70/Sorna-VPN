import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('tunnel_firewall_test',pathlib.Path(__file__).parents[1]/'remote/tunnel_firewall.py');firewall=importlib.util.module_from_spec(spec);spec.loader.exec_module(firewall)

class TunnelFirewallTests(unittest.TestCase):
    def test_preserves_existing_unowned_rule_and_restores_after_mutation_failure(self):
        first={'family':4,'protocol':'tcp','port':28443,'source':'10.0.0.1'}
        second={'family':4,'protocol':'udp','port':51820,'source':''}
        live={tuple(firewall.arguments(first,'-C')[5:])};fail=[False]
        def execute(args):
            key=tuple(args[5:]);action=args[3]
            if action=='-C':return 0 if key in live else 1
            if action=='-I':
                live.add(key)
                if fail[0]:fail[0]=False;raise TimeoutError('command timed out after mutation')
            else:live.discard(key)
            return 0
        with tempfile.TemporaryDirectory() as tmp,patch.object(firewall,'ROOT',pathlib.Path(tmp)),patch.object(firewall,'execute',side_effect=execute):
            self.assertEqual(firewall.apply([first]),[])
            fail[0]=True
            with self.assertRaises(TimeoutError):firewall.apply([first,second])
            self.assertEqual(len(live),1);self.assertEqual(json.loads((firewall.ROOT/'firewall-state.json').read_text()),[])
            self.assertEqual(firewall.apply([first,second]),[second])
            firewall.apply([]);self.assertEqual(len(live),1)
    def test_ipv6_rules_use_ip6tables_and_reject_invalid_source_family(self):
        rule={'family':6,'protocol':'tcp','port':28443,'source':'2001:db8::1'}
        self.assertEqual(firewall.arguments(rule,'-C')[0],'ip6tables')
        with self.assertRaises(ValueError):firewall.arguments(dict(rule,source='10.0.0.1'),'-C')
