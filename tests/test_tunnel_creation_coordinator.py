import copy,importlib.util,pathlib,sys,tempfile,types,unittest
from contextlib import nullcontext
from unittest.mock import patch,MagicMock
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
spec=importlib.util.spec_from_file_location('coordinator_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class CreationCoordinator(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=pathlib.Path(self.temp.name)
        for target,value in [('ROOT',self.root),('tunnel_removal_lock',nullcontext)]:
            item=patch.object(p,target,value);item.start();self.addCleanup(item.stop)
        self.definition={'id':'coordinated','managedInstanceId':'coordinated','name':'Coordinated','type':'reverse','entryServerId':'entry','exitServerId':'main','ports':{'wireguard':51821},'targetPorts':{'wireguard':51820},'protocolTypes':{},'relayPort':24444,'entryGeneration':'generation-'+'a'*24,'exitGeneration':'generation-'+'b'*24}
        p.save('settings.json',{'nodeId':'main','host':'192.0.2.2','ports':{'wireguard':51820},'selectedProtocolIds':['wireguard']})
        self.peer={'nodeId':'entry','host':'192.0.2.1','port':22,'username':'root','hostKey':'test-pinned-key'};p.save('inventory-peers.json',[self.peer])
        self.credentials={role:{'certificate':role+' cert','privateKey':role+' private','ca':'ca'} for role in ['server','client']}
        self.generator=MagicMock(return_value=self.credentials)
        item=patch.dict(sys.modules,{'tunnel_pki':types.SimpleNamespace(generate_credentials=self.generator)});item.start();self.addCleanup(item.stop)
        self.calls=[]

    def acknowledge(self,node,identifier,payload):
        journal=p.load('tunnel-create-pending.json');self.assertEqual(journal['attempted'],{'operation':payload['operation'],'nodeId':node})
        self.calls.append((node,copy.deepcopy(payload)))
        generation=self.definition['entryGeneration' if node=='entry' else 'exitGeneration'];operation=payload['operation']
        if operation=='stage':return {'generation':generation,'role':'server' if (node=='entry')==(self.definition['type']=='reverse') else 'client'}
        if operation=='health':return {'success':True,'serviceActive':True,'listenersVerified':True,'peerTlsVerified':True,'generation':generation,'mode':self.definition['type'],'side':'entry' if node=='entry' else 'exit'}
        return {'success':True,'id':identifier,'generation':generation,'reserved':True,'committed':True}

    def test_reverse_stages_server_first_commits_main_last_and_retries_completed_without_new_keys(self):
        with patch.object(p,'tunnel_peer_call',side_effect=self.acknowledge):
            result=p.coordinate_tunnel_creation(self.definition);self.assertTrue(result['completed'])
            self.assertEqual([(payload['operation'],node) for node,payload in self.calls],p.creation_coordinator_steps(self.definition))
            self.assertEqual(self.calls[2][0],'entry');self.assertEqual(self.calls[-1][0],'main')
            self.assertTrue(p.coordinate_tunnel_creation(self.definition)['completed']);self.assertEqual(len(self.calls),10)
        self.generator.assert_called_once();self.assertEqual(p.load('tunnel-create-pending.json')['phase'],'completed')

    def test_standard_stages_exit_server_first(self):
        self.definition['type']='standard'
        with patch.object(p,'tunnel_peer_call',side_effect=self.acknowledge):p.coordinate_tunnel_creation(self.definition)
        self.assertEqual(self.calls[2][0],'main');self.assertEqual(self.calls[2][1]['credentials'],self.credentials['server'])

    def test_disconnect_during_activation_resumes_same_generation_and_credentials(self):
        failed=[]
        def interrupted(node,identifier,payload):
            if payload['operation']=='activate' and not failed:
                failed.append(True);raise TimeoutError('ambiguous SSH disconnect')
            return self.acknowledge(node,identifier,payload)
        with patch.object(p,'tunnel_peer_call',side_effect=interrupted):
            with self.assertRaises(TimeoutError):p.coordinate_tunnel_creation(self.definition)
        saved=p.load('tunnel-create-pending.json');self.assertEqual(saved['next'],4);self.assertEqual(saved['attempted']['operation'],'activate')
        with patch.object(p,'tunnel_peer_call',side_effect=self.acknowledge):self.assertTrue(p.coordinate_tunnel_creation()['completed'])
        self.generator.assert_called_once();self.assertEqual(p.load('tunnel-create-pending.json')['credentials'],saved['credentials'])

    def test_wrong_ack_does_not_advance_and_different_operation_is_blocked(self):
        with patch.object(p,'tunnel_peer_call',return_value={'success':True,'generation':'wrong'}):
            with self.assertRaisesRegex(ValueError,'acknowledgement differs'):p.coordinate_tunnel_creation(self.definition)
        self.assertEqual(p.load('tunnel-create-pending.json')['next'],0)
        with self.assertRaisesRegex(ValueError,'requires recovery'):p.coordinate_tunnel_creation({**self.definition,'name':'Other'})

    def test_changed_pinned_endpoint_blocks_resume_before_remote_call(self):
        with patch.object(p,'tunnel_peer_call',side_effect=TimeoutError):
            with self.assertRaises(TimeoutError):p.coordinate_tunnel_creation(self.definition)
        p.save('inventory-peers.json',[{**self.peer,'hostKey':'changed-key'}])
        with patch.object(p,'tunnel_peer_call') as remote:
            with self.assertRaisesRegex(ValueError,'endpoints changed'):p.coordinate_tunnel_creation()
        remote.assert_not_called()

    def test_unacknowledged_commit_is_retried_before_completed(self):
        def interrupted(node,identifier,payload):
            if payload['operation']=='commit-creation' and node=='main':raise TimeoutError('lost commit response')
            return self.acknowledge(node,identifier,payload)
        with patch.object(p,'tunnel_peer_call',side_effect=interrupted):
            with self.assertRaises(TimeoutError):p.coordinate_tunnel_creation(self.definition)
        self.assertEqual(p.load('tunnel-create-pending.json')['next'],9)
        self.calls=[]
        with patch.object(p,'tunnel_peer_call',side_effect=self.acknowledge):self.assertTrue(p.coordinate_tunnel_creation()['completed'])
        self.assertEqual(len(self.calls),1);self.assertEqual(self.calls[0][1]['operation'],'commit-creation')

    def incomplete(self):
        with patch.object(p,'tunnel_peer_call',side_effect=TimeoutError):
            with self.assertRaises(TimeoutError):p.coordinate_tunnel_creation(self.definition)

    def cancel_ack(self,node,identifier,payload):
        self.calls.append((node,payload.copy()))
        if payload['operation']=='creation-status':return {'id':identifier,'generation':payload['generation'],'state':'committed' if node=='main' else 'reserved'}
        return {'success':True,'generation':payload['generation'],'cancelled':True}

    def test_cancellation_rolls_main_back_first_then_peer_and_is_repeatable(self):
        self.incomplete();self.calls=[]
        with patch.object(p,'tunnel_peer_call',side_effect=self.cancel_ack):
            self.assertTrue(p.cancel_coordinated_tunnel_creation()['cancelled'])
            self.assertTrue(p.cancel_coordinated_tunnel_creation()['cancelled'])
        self.assertEqual([(node,payload['operation']) for node,payload in self.calls],[('main','creation-status'),('main','rollback-creation'),('entry','creation-status'),('entry','rollback-creation')])
        self.assertTrue(p.coordinate_tunnel_creation()['cancelled'])

    def test_absent_reservation_does_not_trigger_rollback(self):
        self.incomplete()
        def absent(node,identifier,payload):
            self.assertEqual(payload['operation'],'creation-status')
            return {'id':identifier,'generation':payload['generation'],'state':'absent'}
        with patch.object(p,'tunnel_peer_call',side_effect=absent) as remote:self.assertTrue(p.cancel_coordinated_tunnel_creation()['cancelled'])
        self.assertEqual(remote.call_count,2)

    def test_disconnect_during_peer_rollback_resumes_same_participant(self):
        self.incomplete()
        def disconnected(node,identifier,payload):
            if node=='entry' and payload['operation']=='rollback-creation':raise TimeoutError('lost rollback reply')
            return self.cancel_ack(node,identifier,payload)
        with patch.object(p,'tunnel_peer_call',side_effect=disconnected):
            with self.assertRaises(TimeoutError):p.cancel_coordinated_tunnel_creation()
        self.assertEqual(p.load('tunnel-create-pending.json')['cancelNext'],1)
        self.assertEqual(p.load('tunnel-create-pending.json')['phase'],'cancelling')
        with self.assertRaisesRegex(ValueError,'cancellation must be resumed'):p.coordinate_tunnel_creation(self.definition)
        self.calls=[]
        with patch.object(p,'tunnel_peer_call',side_effect=self.cancel_ack):self.assertTrue(p.cancel_coordinated_tunnel_creation()['cancelled'])
        self.assertTrue(all(node=='entry' for node,_ in self.calls))

    def test_invalid_status_or_generation_does_not_release_pending_journal(self):
        self.incomplete()
        with patch.object(p,'tunnel_peer_call',return_value={'id':'other','generation':self.definition['exitGeneration'],'state':'absent'}):
            with self.assertRaisesRegex(ValueError,'status could not be verified'):p.cancel_coordinated_tunnel_creation()
        self.assertEqual(p.load('tunnel-create-pending.json')['cancelNext'],0)

    def test_completed_creation_cannot_be_cancelled_through_failed_creation_path(self):
        with patch.object(p,'tunnel_peer_call',side_effect=self.acknowledge):p.coordinate_tunnel_creation(self.definition)
        with self.assertRaisesRegex(ValueError,'normal coordinated tunnel removal'):p.cancel_coordinated_tunnel_creation()

    def test_target_catalog_omits_secrets_disabled_and_unsupported_protocols(self):
        settings=p.load('settings.json');settings['disabledProtocolIds']=['disabled'];p.save('settings.json',settings)
        p.save('xray.json',{'inbounds':[{'tag':'vless-installed','protocol':'vless','port':18443,'settings':{'clients':[{'id':'private-user'}]}},{'tag':'disabled','protocol':'trojan','port':18444},{'tag':'http','protocol':'http','port':18080},{'tag':'ss-old','protocol':'shadowsocks','port':18081,'settings':{'method':'aes-256-gcm'}}]})
        result=p.local_tunnel_creation_targets()
        self.assertEqual(result,{'nodeId':'main','targets':[{'tag':'wireguard','port':51820,'protocol':'wireguard'},{'tag':'vless-installed','port':18443,'protocol':'vless'}]})
        self.assertNotIn('private-user',str(result))

    def test_web_creation_derives_targets_and_repeatable_generations_server_side(self):
        identifier='web-'+'c'*32
        request={'id':identifier,'name':'Web bridge','type':'standard','entryServerId':'entry','exitServerId':'main','ports':{'wireguard':51823,'vless':28443},'relayPort':24446}
        catalog={'nodeId':'main','targets':[{'tag':'wireguard','port':51820,'protocol':'wireguard'},{'tag':'vless','port':18443,'protocol':'vless'}]}
        with patch.object(p,'tunnel_creation_targets',return_value=catalog),patch.object(p,'coordinate_tunnel_creation',return_value={'completed':True}) as coordinator:
            p.create_tunnel_from_request(request);p.create_tunnel_from_request(request)
        first=coordinator.call_args_list[0].args[0];self.assertEqual(first,coordinator.call_args_list[1].args[0])
        self.assertEqual(first['targetPorts'],{'wireguard':51820,'vless':18443});self.assertEqual(first['protocolTypes'],{'vless':'vless'})
        self.assertNotEqual(first['entryGeneration'],first['exitGeneration'])

    def test_web_request_cannot_supply_credentials_targets_or_uninstalled_tag(self):
        request={'id':'web-'+'c'*32,'name':'Web bridge','type':'standard','entryServerId':'entry','exitServerId':'main','ports':{'unknown':12345},'relayPort':24446}
        with patch.object(p,'coordinate_tunnel_creation') as coordinator,patch.object(p,'tunnel_creation_targets',return_value={'nodeId':'main','targets':[]}):
            with self.assertRaisesRegex(ValueError,'enabled installed target'):p.create_tunnel_from_request(request)
            for field in ['credentials','targetPorts','entryGeneration']:
                with self.assertRaisesRegex(ValueError,'Exact tunnel creation fields'):p.create_tunnel_from_request({**request,field:{}})
        coordinator.assert_not_called()

    def test_public_status_never_exposes_endpoint_keys_or_private_credentials(self):
        self.incomplete();result=p.public_tunnel_creation_status()
        self.assertEqual(result['phase'],'running');self.assertEqual(result['completedSteps'],0)
        self.assertNotIn('credentials',result);self.assertNotIn('endpoints',result)
        self.assertNotIn('private',str(result));self.assertNotIn('test-pinned-key',str(result))

    def test_target_inventory_rejects_wrong_node_and_duplicate_tags(self):
        for response in [{'nodeId':'other','targets':[]},{'nodeId':'entry','targets':[{'tag':'wireguard','port':51820,'protocol':'wireguard'}]*2}]:
            with patch.object(p,'tunnel_peer_call',return_value=response):
                with self.assertRaises(ValueError):p.tunnel_creation_targets('entry')

    def test_creation_rpc_rejects_non_main_and_invalid_argument_counts(self):
        for method in ['createTunnel','getTunnelCreationTargets']:
            with self.assertRaisesRegex(ValueError,'One creation request'):p._rpc(method,[])
        for method in ['getTunnelCreationStatus','resumeTunnelCreation','cancelTunnelCreation']:
            with self.assertRaisesRegex(ValueError,'takes no arguments'):p._rpc(method,['extra'])
        p.save('settings.json',{'nodeId':'entry'})
        with self.assertRaisesRegex(ValueError,'main panel'):p._rpc('getTunnelCreationStatus',[])

if __name__=='__main__':unittest.main()
