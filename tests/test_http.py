import hashlib
import http.client
import importlib.util
import json
import pathlib
import tempfile
import threading
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('plane_http',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)

class ControlPlaneHTTPTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name)
        self.patch=patch.object(plane,'ROOT',self.root);self.patch.start()
        salt='a1'*16
        plane.save('auth.json',{'username':'admin','salt':salt,'hash':hashlib.pbkdf2_hmac('sha256',b'valid-test-password',bytes.fromhex(salt),600000).hex()})
        plane.save('clients.json',[]);plane.SESSIONS.clear();plane.ATTEMPTS.clear()
        self.server=plane.http.server.ThreadingHTTPServer(('127.0.0.1',0),plane.Handler)
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
    def tearDown(self):
        self.server.shutdown();self.server.server_close();self.patch.stop();self.tmp.cleanup()
    def request(self,path,data,headers=None):
        conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port)
        conn.request('POST',path,json.dumps(data),headers or {'Content-Type':'application/json'})
        response=conn.getresponse();result=(response.status,json.loads(response.read()),response.getheader('Set-Cookie'));conn.close();return result
    def test_authentication_required_before_client_data_is_read(self):
        status,body,_=self.request('/api/rpc',{'method':'getClients','args':[]})
        self.assertEqual(status,401)
        self.assertNotIn('result',body)
    def test_installation_blocks_requests_but_keeps_health_and_logout_available(self):
        plane.save('installation.json',{'state':'running'})
        with patch.object(plane,'rpc') as invoke:
            status,body,_=self.request('/api/rpc',{'method':'getClients','args':[]})
            self.assertEqual(status,503)
            self.assertEqual(body['retryAfterSeconds'],30)
            invoke.assert_not_called()
        self.assertEqual(self.request('/api/login',{'username':'admin','password':'valid-test-password'})[0],503)
        self.assertEqual(self.request('/api/logout',{})[0],200)
        for path,expected in [('/api/health',200),('/api/profile',503),('/sub/test',503)]:
            conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port)
            conn.request('GET',path);response=conn.getresponse()
            self.assertEqual(response.status,expected);response.read();conn.close()
        plane.save('installation.json',{'state':'completed'})
        self.assertEqual(self.request('/api/login',{'username':'admin','password':'valid-test-password'})[0],200)

    def test_pending_protocol_addition_blocks_direct_rpc_without_mutation(self):
        plane.save('protocol-additions.json',{'version':1})
        with patch.object(plane,'_rpc') as invoke:
            with self.assertRaises(plane.InstallationInProgress):plane.rpc('getClients',[])
            invoke.assert_not_called()
    def test_non_object_json_is_rejected_without_server_error(self):
        for payload in [[],None,'login',42]:
            self.assertEqual(self.request('/api/login',payload)[0],400)
        self.assertEqual(plane.SESSIONS,{})
    def test_failed_creation_returns_recovery_progress_without_private_failure_or_credentials(self):
        _,_,cookie=self.request('/api/login',{'username':'admin','password':'valid-test-password'})
        definition={'id':'web-'+'a'*32,'name':'Pending test','type':'standard','entryServerId':'entry','exitServerId':'main'}
        plane.save('tunnel-create-pending.json',{'definition':definition,'phase':'running','next':0,'attempted':{'operation':'reserve-creation','nodeId':'entry'},'credentials':{'privateKey':'private-test-material'},'endpoints':{'secret':'private-host'}})
        with patch.object(plane,'rpc',side_effect=ValueError('private-test-material private-host')):
            status,body,_=self.request('/api/rpc',{'method':'createTunnel','args':[{}]},{'Content-Type':'application/json','Cookie':cookie.split(';')[0]})
        self.assertEqual(status,400)
        self.assertEqual(body['creation']['id'],definition['id'])
        self.assertEqual(body['creation']['attempted'],{'operation':'reserve-creation','nodeId':'entry'})
        self.assertEqual(body['creation']['completedSteps'],0)
        self.assertNotIn('private-test-material',json.dumps(body));self.assertNotIn('private-host',json.dumps(body))
        self.assertEqual(plane.load('tunnel-create-pending.json')['next'],0)
    def test_invalid_rpc_envelope_never_reaches_mutations(self):
        _,_,cookie=self.request('/api/login',{'username':'admin','password':'valid-test-password'})
        headers={'Content-Type':'application/json','Cookie':cookie.split(';')[0]}
        with patch.object(plane,'rpc') as invoke:
            for payload in [{'method':None},{'method':[]},{'method':''},{'method':'getClients','args':{}},{'method':'getClients','args':None}]:
                self.assertEqual(self.request('/api/rpc',payload,headers)[0],400)
            invoke.assert_not_called()
    def test_panel_access_reads_installed_values_without_authentication_secrets(self):
        plane.save('settings.json',{'panelPort':9443,'panelTls':False})
        auth=plane.load('auth.json');auth['sessionTimeoutMinutes']=120;plane.save('auth.json',auth)
        self.assertEqual(self.request('/api/rpc',{'method':'getPanelAccess','args':[]})[0],401)
        _,_,cookie=self.request('/api/login',{'username':'admin','password':'valid-test-password'})
        status,body,_=self.request('/api/rpc',{'method':'getPanelAccess','args':[]},{'Content-Type':'application/json','Cookie':cookie.split(';')[0]})
        self.assertEqual(status,200)
        self.assertEqual(body['result'],{'username':'admin','port':9443,'httpsEnabled':False,'sessionTimeoutMinutes':120})
        self.assertNotIn(auth['salt'],json.dumps(body));self.assertNotIn(auth['hash'],json.dumps(body))
    def test_password_rotation_invalidates_existing_web_session(self):
        status,_,cookie=self.request('/api/login',{'username':'admin','password':'valid-test-password'},{'Content-Type':'application/json','X-Forwarded-Proto':'https'})
        self.assertEqual(status,200);self.assertIn('HttpOnly',cookie);self.assertIn('Secure',cookie);self.assertIn('SameSite=Strict',cookie)
        header={'Content-Type':'application/json','Cookie':cookie.split(';')[0]}
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},header)[0],200)
        auth=plane.load('auth.json');auth['hash']='b2'*32;plane.save('auth.json',auth)
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},header)[0],401)
    def test_cross_origin_plain_text_login_is_rejected(self):
        self.assertEqual(self.request('/api/login',{'username':'admin','password':'valid-test-password'},{'Content-Type':'text/plain'})[0],415)
    def test_configured_timeout_controls_cookie_and_server_expiry(self):
        auth=plane.load('auth.json');auth['sessionTimeoutMinutes']=5;plane.save('auth.json',auth)
        status,_,cookie=self.request('/api/login',{'username':'admin','password':'valid-test-password'})
        self.assertEqual(status,200);self.assertIn('Max-Age=300',cookie)
        header={'Content-Type':'application/json','Cookie':cookie.split(';')[0]}
        token=cookie.split(';')[0].split('=',1)[1]
        expires=plane.SESSIONS[token]['expires']
        with patch.object(plane.time,'time',return_value=expires-1):
            self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},header)[0],200)
        with patch.object(plane.time,'time',return_value=expires):
            self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},header)[0],401)
        self.assertNotIn(token,plane.SESSIONS)
    def test_cross_process_policy_change_invalidates_session(self):
        _,_,cookie=self.request('/api/login',{'username':'admin','password':'valid-test-password'})
        header={'Content-Type':'application/json','Cookie':cookie.split(';')[0]}
        previous_sessions=plane.SESSIONS.copy()
        plane.save('settings.json',{})
        plane.rpc('updatePanelAccess',[{'sessionTimeoutMinutes':120}])
        # A separate SSH process cannot clear the web process's in-memory sessions.
        plane.SESSIONS.update(previous_sessions)
        self.assertEqual(plane.load('auth.json')['sessionTimeoutMinutes'],120)
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},header)[0],401)
        _,_,new_cookie=self.request('/api/login',{'username':'admin','password':'valid-test-password'})
        self.assertIn('Max-Age=7200',new_cookie)
    def test_invalid_timeout_does_not_change_saved_credentials(self):
        plane.save('settings.json',{});before=plane.load('auth.json')
        for value in [True,0,-1,1441,1.5,'30',None]:
            with self.assertRaises(ValueError):plane.rpc('updatePanelAccess',[{'username':'other','sessionTimeoutMinutes':value}])
            self.assertEqual(plane.load('auth.json'),before)
    def test_unchanged_panel_port_allows_credentials_update_but_changed_port_is_rejected(self):
        plane.save('settings.json',{'panelPort':8443})
        plane.rpc('updatePanelAccess',[{'username':'updated','port':8443}])
        self.assertEqual(plane.load('auth.json')['username'],'updated')
        with self.assertRaises(ValueError):plane.rpc('updatePanelAccess',[{'username':'rejected','port':9443}])
        self.assertEqual(plane.load('auth.json')['username'],'updated')
    def test_login_rate_limit_stops_repeated_password_attempts(self):
        for _ in range(5):self.assertEqual(self.request('/api/login',{'username':'admin','password':'invalid'})[0],401)
        self.assertEqual(self.request('/api/login',{'username':'admin','password':'invalid'})[0],429)

    def test_proxy_login_limit_does_not_block_a_different_client(self):
        first={'Content-Type':'application/json','X-Real-IP':'198.51.100.10'}
        second={'Content-Type':'application/json','X-Real-IP':'198.51.100.11'}
        for _ in range(5):self.assertEqual(self.request('/api/login',{'username':'admin','password':'invalid'},first)[0],401)
        self.assertEqual(self.request('/api/login',{'username':'admin','password':'invalid'},first)[0],429)
        self.assertEqual(self.request('/api/login',{'username':'admin','password':'valid-test-password'},second)[0],200)

    def test_logout_revokes_only_current_session_and_expires_cookie(self):
        _,_,first=self.request('/api/login',{'username':'admin','password':'valid-test-password'})
        _,_,second=self.request('/api/login',{'username':'admin','password':'valid-test-password'})
        first_header={'Content-Type':'application/json','Cookie':first.split(';')[0],'X-Forwarded-Proto':'https'}
        second_header={'Content-Type':'application/json','Cookie':second.split(';')[0]}
        status,body,cookie=self.request('/api/logout',{},first_header)
        self.assertEqual(status,200);self.assertTrue(body['ok'])
        for flag in ['Max-Age=0','HttpOnly','SameSite=Strict','Path=/api','Secure']:self.assertIn(flag,cookie)
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},first_header)[0],401)
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},second_header)[0],200)
        self.assertEqual(self.request('/api/logout',{},first_header)[0],200)

    def test_logout_without_cookie_is_idempotent(self):
        self.assertEqual(self.request('/api/logout',{})[0],200)
        self.assertEqual(plane.SESSIONS,{})

    def issue_api_token(self):
        _,_,cookie=self.request('/api/login',{'username':'admin','password':'valid-test-password'})
        header={'Content-Type':'application/json','Cookie':cookie.split(';')[0],'X-Forwarded-Proto':'https'}
        status,body,_=self.request('/api/rpc',{'method':'rotateApiToken','args':[]},header)
        self.assertEqual(status,200)
        return body['result']['token'],header

    def test_api_token_uses_https_and_hash_only_storage(self):
        token,header=self.issue_api_token()
        self.assertNotIn(token,(self.root/'api-token.json').read_text())
        status,body,_=self.request('/api/rpc',{'method':'getApiAccess','args':[]},header)
        self.assertTrue(body['result']['enabled']);self.assertNotIn('token',body['result']);self.assertNotIn('digest',body['result'])
        bearer={'Content-Type':'application/json','Authorization':'Bearer '+token,'X-Forwarded-Proto':'https'}
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},bearer)[0],200)
        bearer.pop('X-Forwarded-Proto')
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},bearer)[0],403)
        header.pop('X-Forwarded-Proto')
        self.assertEqual(self.request('/api/rpc',{'method':'rotateApiToken','args':[]},header)[0],403)

    def test_api_rotation_and_revocation_invalidate_previous_token(self):
        token,header=self.issue_api_token()
        bearer={'Content-Type':'application/json','Authorization':'Bearer '+token,'X-Forwarded-Proto':'https'}
        _,body,_=self.request('/api/rpc',{'method':'rotateApiToken','args':[]},header)
        self.assertNotEqual(token,body['result']['token'])
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},bearer)[0],401)
        bearer['Authorization']='Bearer '+body['result']['token']
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},bearer)[0],200)
        self.assertEqual(self.request('/api/rpc',{'method':'revokeApiToken','args':[]},header)[0],200)
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},bearer)[0],401)

    def test_api_token_cannot_expand_scope_even_with_valid_cookie(self):
        token,header=self.issue_api_token();header['Authorization']='Bearer '+token
        for method in ['rotateApiToken','updatePanelAccess','authorizeInventory','getInventoryKey']:
            self.assertEqual(self.request('/api/rpc',{'method':method,'args':[]},header)[0],403)
        header['Authorization']='Bearer invalid'
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},header)[0],401)

    def test_api_expiry_and_admin_change_revoke_access(self):
        token,_=self.issue_api_token()
        bearer={'Content-Type':'application/json','Authorization':'Bearer '+token,'X-Forwarded-Proto':'https'}
        expires=plane.load('api-token.json')['expiresAt']
        with patch.object(plane.time,'time',return_value=expires):
            self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},bearer)[0],401)
        auth=plane.load('auth.json');auth['username']='changed';plane.save('auth.json',auth)
        self.assertEqual(self.request('/api/rpc',{'method':'getClients','args':[]},bearer)[0],401)

if __name__=='__main__':unittest.main()
