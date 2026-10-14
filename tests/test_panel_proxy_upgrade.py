import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location('proxy_upgrade',pathlib.Path(__file__).parents[1]/'scripts/panel-proxy-upgrade.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class ProxyUpgradeTests(unittest.TestCase):
    def test_only_owned_api_block_changes_and_reapplication_is_idempotent(self):
        before='server { listen 18445 ssl; server_name existing.example; location /api/ { proxy_pass http://127.0.0.1:8091; proxy_set_header X-Forwarded-Proto $scheme; } location /sub/ { proxy_pass http://127.0.0.1:8091; } }'
        expected=before.replace('proxy_set_header X-Forwarded-Proto $scheme;','proxy_set_header X-Forwarded-Proto $scheme; proxy_set_header X-Real-IP $remote_addr;')
        self.assertEqual(p.upgraded_panel_proxy(before),expected)
        self.assertEqual(p.upgraded_panel_proxy(expected),expected)
    def test_ambiguous_or_unowned_proxy_is_rejected(self):
        for value in ['', 'location /api/ { }','location /api/ { location /nested/ {} }','location /api/ { proxy_pass http://127.0.0.1:9999; }']:
            with self.assertRaises(ValueError):p.upgraded_panel_proxy(value)
    def test_existing_untrusted_or_duplicate_address_header_is_rejected(self):
        block='location /api/ { proxy_pass http://127.0.0.1:8091; proxy_set_header X-Forwarded-Proto $scheme; %s }'
        for header in ['proxy_set_header X-Real-IP $http_x_real_ip;','proxy_set_header X-Real-IP $remote_addr; proxy_set_header X-Real-IP $remote_addr;']:
            with self.assertRaises(ValueError):p.upgraded_panel_proxy(block%header)
