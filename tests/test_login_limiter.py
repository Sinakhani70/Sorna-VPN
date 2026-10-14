import concurrent.futures
import importlib.util
import pathlib
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('login_limiter_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class LoginLimiterTests(unittest.TestCase):
    def setUp(self):p.ATTEMPTS.clear()
    def test_only_loopback_proxy_may_supply_a_single_canonical_client_address(self):
        self.assertEqual(p.login_client_address('127.0.0.1','198.51.100.10'),'198.51.100.10')
        self.assertEqual(p.login_client_address('::1','2001:0db8::1'),'2001:db8::1')
        self.assertEqual(p.login_client_address('198.51.100.9','198.51.100.10'),'198.51.100.9')
        for value in ['198.51.100.10, 198.51.100.11','arbitrary','fe80::1%eth0','',None]:
            self.assertEqual(p.login_client_address('127.0.0.1',value),'127.0.0.1')
        self.assertEqual(p.login_client_address('::1','::ffff:198.51.100.10'),'198.51.100.10')

    def test_concurrent_attempts_reserve_exactly_five_slots(self):
        with patch.object(p.time,'monotonic',return_value=100),concurrent.futures.ThreadPoolExecutor(max_workers=20) as pool:
            allowed=list(pool.map(p.reserve_login_attempt,['198.51.100.10']*40))
        self.assertEqual(sum(allowed),5)
        self.assertEqual(len(p.ATTEMPTS['198.51.100.10']),5)

    def test_expired_attempts_release_the_source_without_resetting_other_sources(self):
        with patch.object(p.time,'monotonic',return_value=100):
            for _ in range(5):self.assertTrue(p.reserve_login_attempt('198.51.100.10'))
            self.assertFalse(p.reserve_login_attempt('198.51.100.10'))
        with patch.object(p.time,'monotonic',return_value=160):
            self.assertTrue(p.reserve_login_attempt('198.51.100.10'))
        self.assertEqual(p.ATTEMPTS['198.51.100.10'],[160])

    def test_source_capacity_is_bounded_without_evicting_active_limits(self):
        p.ATTEMPTS.update({str(index):[100] for index in range(p.MAX_LOGIN_SOURCES)})
        with patch.object(p.time,'monotonic',return_value=100):
            self.assertFalse(p.reserve_login_attempt('new-source'))
        self.assertEqual(len(p.ATTEMPTS),p.MAX_LOGIN_SOURCES)
        with patch.object(p.time,'monotonic',return_value=160):
            self.assertTrue(p.reserve_login_attempt('new-source'))
        self.assertEqual(p.ATTEMPTS,{'new-source':[160]})
