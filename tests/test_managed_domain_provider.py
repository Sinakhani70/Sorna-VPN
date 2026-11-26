import importlib.util
import pathlib
import unittest

spec=importlib.util.spec_from_file_location('provider_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
plane=importlib.util.module_from_spec(spec)
spec.loader.exec_module(plane)

class ProviderTests(unittest.TestCase):
    def test_installed_public_domain_services_are_identified_by_exact_suffix(self):
        for suffix,provider in [('sslip.io','sslip'),('nip.io','nip'),('traefik.me','traefik'),('a-i.st','open-domain'),('a-i.sh','open-domain'),('duckdns.org','duckdns'),('dynu.net','dynu'),('freeddns.org','dynu')]:
            with self.subTest(suffix=suffix):
                self.assertEqual(plane.managed_domain_provider('SORNA-155-103-69-51.'+suffix.upper()+'.'),{'baseDomain':suffix,'dnsProvider':provider})

    def test_unknown_and_similar_suffixes_are_not_mislabeled(self):
        for hostname in ['vpn.example.org','evilsslip.io','vpn.sslip.io.example.org','nip.io','']:
            with self.subTest(hostname=hostname):self.assertIsNone(plane.managed_domain_provider(hostname))

if __name__=='__main__':unittest.main()
