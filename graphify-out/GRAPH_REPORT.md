# Graph Report - sorna-vpn (1)  (2026-11-21)

## Corpus Check
- 423 files · ~265,474 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 2, .example 1, .lock 1)

## Summary
- 3262 nodes · 7172 edges · 192 communities (116 shown, 76 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 219 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Desktop UI Screens & Props
- Provisioning Python Tests
- App Shell & Installer UI
- Python Stdlib Imports (A)
- Shared UI Components
- SSH Exec & Auth Session
- Panel Proxy Deployment Scripts
- Remote Provisioner (provision.py)
- WireGuard & SSH Services
- Certificates & Managed Domain
- Xray Clients & Inbound UI
- Python Stdlib Imports (B)
- Certificate Coordination RPC
- Routing Config Managers UI
- Tunnel Config & GOST Relay
- Secure Credential Generation
- Cluster Preflight & Validation
- Live Client Enforcement
- Control Plane HTTP & Certs
- Tunnel Creation Reservations
- Routing Service
- Login Proxy Smoke Tests
- Client Model & Revisions
- Node Provisioning
- Server Preflight Inspection
- SSH Protocol Probes
- Tunnel Inventory & Orchestrator
- Network Map Visualization
- QR & Tunnel Selectors
- Preparation Job
- Tunnel Lifecycle & Quota State
- WebSocket Settings Tests
- package.json Metadata
- Dev Dependencies
- Client Journal Recovery
- Live Tunnel Test Harness
- Cluster Inventory Tests
- Custom Inbound Changes
- Control Plane HTTP Tests
- Creation Coordinator Tests
- Community 40
- Community 41
- Community 42
- Community 43
- Community 44
- Community 45
- Community 46
- Community 47
- Community 48
- Community 49
- Community 50
- Community 51
- Community 52
- Community 53
- Community 54
- Community 55
- Community 56
- Community 57
- Community 58
- Community 59
- Community 60
- Community 61
- Community 62
- Community 63
- Community 64
- Community 65
- Community 66
- Community 67
- Community 68
- Community 69
- Community 70
- Community 71
- Community 72
- Community 73
- Community 74
- Community 75
- Community 76
- Community 77
- Community 78
- Community 79
- Community 80
- Community 81
- Community 82
- Community 83
- Community 84
- Community 85
- Community 86
- Community 87
- Community 88
- Community 89
- Community 90
- Community 91
- Community 92
- Community 93
- Community 94
- Community 95
- Community 96
- Community 97
- Community 98
- Community 99
- Community 100
- Community 101
- Community 102
- Community 103
- Community 104
- Community 105
- Community 106
- Community 107
- Community 108
- Community 109
- Community 110
- Community 111
- Community 112
- Community 113
- Community 114
- Community 115
- Community 116
- Community 117
- Community 118
- Community 119
- Community 120
- Community 121
- Community 122
- Community 123
- Community 124
- Community 125
- Community 126
- Community 127
- Community 128
- Community 129
- Community 130
- Community 131
- Community 132
- Community 133
- Community 134
- Community 135
- Community 136
- Community 137
- Community 138
- Community 139
- Community 140
- Community 141
- Community 142
- Community 143
- Community 144
- Community 145
- Community 146
- Community 147
- Community 148
- Community 149
- Community 150
- Community 151
- Community 152
- Community 153
- Community 154
- Community 155
- Community 156
- Community 157
- Community 158
- Community 159
- Community 160
- Community 161
- Community 162
- Community 163
- Community 164
- Community 165
- Community 166
- Community 167
- Community 168
- Community 169
- Community 170
- Community 171
- Community 172
- Community 173
- Community 174
- Community 175
- Community 176
- Community 178
- Community 180
- Community 181
- Community 182
- Community 187
- Community 188
- Community 189
- Community 190

## God Nodes (most connected - your core abstractions)
1. `ProvisioningTests` - 108 edges
2. `_rpc()` - 94 edges
3. `react` - 76 edges
4. `load()` - 76 edges
5. `useApp()` - 65 edges
6. `lucide-react` - 58 edges
7. `command()` - 54 edges
8. `liveServerDetected()` - 52 edges
9. `wireguardAndSshService` - 52 edges
10. `SornaApiService` - 50 edges

## Surprising Connections (you probably didn't know these)
- `interrupted()` --calls--> `save()`  [INFERRED]
  tests/test_tunnel_registration_scope.py → remote/control_plane.py
- `Registration flock Lock & tunnel-registration-pending.json Recovery Record` --semantically_similar_to--> `Transactional Server Operations Rule`  [INFERRED] [semantically similar]
  docs/FRESH-TUNNEL-REGISTRATION-2026-10-10.fa.md → AGENTS.md
- `run_preparation()` --indirect_call--> `lock()`  [INFERRED]
  remote/prepare_installation.py → tests/test_route_worker.py
- `Independent Preparation Tracking & Completion Evidence Guard` --conceptually_related_to--> `Transactional Server Operations Rule`  [INFERRED]
  docs/CURRENT-STATUS-2026-10-13.fa.md → AGENTS.md
- `PROJECT_STATUS.md Task Tracker` --references--> `Test & Verification Baselines`  [INFERRED]
  PROJECT_STATUS.md → AGENTS.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Transactional Journal/Lock/Rollback Pattern** — agents_transactional_server_operations, docs_architecture_two_phase_journals, docs_custom_inbound_crud_2026_10_11_fa_apply_custom_xray_inbounds, docs_fresh_tunnel_registration_2026_10_10_fa_registration_lock_and_pending_record [INFERRED 0.85]
- **Sorna VPN Three-Tier Architecture** — docs_architecture_react_frontend, docs_architecture_electron_desktop_shell, docs_architecture_remote_control_plane [EXTRACTED 1.00]
- **Detached systemd job recovery after SSH loss** — docs_preparation_recovery_2026_10_13_fa_preparation_job, docs_preparation_recovery_2026_10_13_fa_installation_start_cjs, docs_provisioning_recovery_2026_10_13_fa_detached_install [EXTRACTED 1.00]
- **Journal and rollback transactional pattern** — docs_implementation_status_distributed_client_recovery, docs_production_readiness_two_phase_journal, docs_installer_runtime_bundle_2026_10_11_fa_module_journal, docs_managed_domain_fix_2026_10_11_fa_pending_state [INFERRED 0.85]
- **Free a-i.sh domain DNS verification and certificate flow** — docs_installation_start_2026_10_11_fa_free_domain_a_i_sh, docs_initial_domain_dns_2026_10_11_fa_dns_timeout, docs_managed_domain_fix_2026_10_11_fa_certbot_http01, docs_panel_domain_connectivity_2026_10_11_fa_a_i_sh_migration [INFERRED 0.85]
- **Hysteria Binary Bundle, Verify and Install Flow** — remote_assets_readme, remote_assets_readme_gzip_base64_payload, remote_assets_hysteria_license, docs_shadowsocks_hysteria_routing_fa_hysteria2 [INFERRED 0.85]
- **Tunnel Edit/Dependency/Removal Transactional Safety** — docs_web_tunnel_edit_2026_10_10_fa_two_sided_activation_rollback, docs_tunnel_dependencies_2026_10_11_fa_get_tunnel_dependencies_rpc, docs_tunnel_removal_validation_2026_10_11_fa_coordinated_teardown [INFERRED 0.85]
- **Additional Xray Protocol Support (SS-2022, VMess, SOCKS/HTTP/Dokodemo)** — docs_shadowsocks_hysteria_routing_fa_shadowsocks_2022, docs_vmess_implementation_notes_2026_10_11_fa_vmess_uri, docs_xray_protocol_tab_2026_10_11_fa_socks_http_dokodemo [INFERRED 0.75]

## Communities (192 total, 76 thin omitted)

### Community 0 - "Desktop UI Screens & Props"
Cohesion: 0.03
Nodes (69): QrModalProps, TunnelTopologyProps, Props, Props, RouteSimulatorProps, ClientsScreen(), HelpCenterScreen(), normalizeKey() (+61 more)

### Community 2 - "App Shell & Installer UI"
Cohesion: 0.06
Nodes (46): MainExperienceRouter(), TechnicalValue(), TechnicalValueProps, INSTALLER_STEPS_EN, INSTALLER_STEPS_FA, InstallerShell(), InstallerShellProps, Step1Welcome() (+38 more)

### Community 3 - "Python Stdlib Imports (A)"
Cohesion: 0.11
Nodes (17): concurrent_futures, contextlib, copy, fcntl, importlib_util, io, itertools, pathlib (+9 more)

### Community 4 - "Shared UI Components"
Cohesion: 0.09
Nodes (40): lucide-react, react, AddLocationServerModal(), ConfirmDialog(), ConfirmDialogProps, calculateDaysRemaining(), ExpiryCountdownBadge(), ExpiryCountdownProps (+32 more)

### Community 5 - "SSH Exec & Auth Session"
Cohesion: 0.03
Nodes (54): connect(), exec(), abort(), finish(), crypto, main(), ssh, fs (+46 more)

### Community 6 - "Panel Proxy Deployment Scripts"
Cohesion: 0.04
Nodes (49): ref_node_crypto, ref_node_fs, fs, ssh, crypto, fs, ssh, crypto (+41 more)

### Community 7 - "Remote Provisioner (provision.py)"
Cohesion: 0.09
Nodes (56): atomic_binary_copy(), automatic_updates(), binary_digest(), certificates(), check_installation_ports(), check_udp_service_listener(), cleanup_dns_transaction(), configure_hysteria() (+48 more)

### Community 8 - "WireGuard & SSH Services"
Cohesion: 0.08
Nodes (17): tweetnacl, DEFAULT_SSH_CONFIG, DEFAULT_WG_CONFIG, EMPTY_SSH, EMPTY_WG, wireguardAndSshService, encode(), generateWireguardKeyPair() (+9 more)

### Community 9 - "Certificates & Managed Domain"
Cohesion: 0.07
Nodes (24): RFC-1918, IManagedDomainService, INITIAL_MANAGED_DOMAINS, managedDomainService, previewManagedDomains, webRpcResponse(), src_types_index_acmechallengetype, src_types_index_dnsresolverdiagnostic (+16 more)

### Community 10 - "Xray Clients & Inbound UI"
Cohesion: 0.09
Nodes (42): Props, XrayClientsSection(), Props, XrayConfigDiffModal(), XrayImportModal(), SectionTab, XrayInboundDrawer(), XrayInboundList() (+34 more)

### Community 11 - "Python Stdlib Imports (B)"
Cohesion: 0.07
Nodes (22): base64, gzip, hashlib, json, signal, stat, subprocess, sys (+14 more)

### Community 12 - "Certificate Coordination RPC"
Cohesion: 0.05
Nodes (42): request(), configureCertificateCoordinator(), distributeCertificate(), admin, {adminSession}, {app,BrowserWindow,ipcMain,dialog,session,shell,clipboard}, {clusterClients}, {collectServers} (+34 more)

### Community 13 - "Routing Config Managers UI"
Cohesion: 0.09
Nodes (36): BalancersManagerProps, ConfigDiffModal(), ConfigDiffModalProps, ImportExportModal(), ImportExportModalProps, OutboundsManager(), OutboundsManagerProps, PresetsModal() (+28 more)

### Community 14 - "Tunnel Config & GOST Relay"
Cohesion: 0.12
Nodes (41): ipaddress, install(), verified_binary(), configurations(), host_port(), protocol_transports(), GOST v3 configurations for an encrypted entry-to-exit port relay. Certificates…, activate() (+33 more)

### Community 15 - "Secure Credential Generation"
Cohesion: 0.11
Nodes (9): Props, Props, secureBytes(), securePassword(), secureShortId(), secureUuid(), xrayInboundService, XrayInbound (+1 more)

### Community 16 - "Cluster Preflight & Validation"
Cohesion: 0.06
Nodes (37): fs, path, preflightAll(), ssh, {target,ports}, targets(), dns, domain (+29 more)

### Community 17 - "Live Client Enforcement"
Cohesion: 0.05
Nodes (35): ref_node_child_process, ref_node_net, fs, main(), rpc(), waitStatus(), {spawnSync}, ssh (+27 more)

### Community 18 - "Control Plane HTTP & Certs"
Cohesion: 0.09
Nodes (34): hmac, http_cookies, certificate_dns(), resolve(), certificate_key_type(), certificates(), cluster_server_inventory(), read() (+26 more)

### Community 21 - "Login Proxy Smoke Tests"
Cohesion: 0.09
Nodes (20): datetime, http_client, secrets, socket, main(), port(), Candidate login against an isolated loopback nginx and disposable auth state., main() (+12 more)

### Community 22 - "Client Model & Revisions"
Cohesion: 0.12
Nodes (31): client_ingress_settings(), client_model(), client_revision(), cluster_tunnel_inventory(), current_client_profiles(), deleted_client_operation(), deletion_records(), dns_fingerprint() (+23 more)

### Community 23 - "Node Provisioning"
Cohesion: 0.07
Nodes (28): fs, path, {ports}, provisionNodes(), {runProvisioningJob}, runtimeModules(), ssh, crypto (+20 more)

### Community 24 - "Server Preflight Inspection"
Cohesion: 0.08
Nodes (17): os, platform, inspect_ports(), inspect_server(), inspect_wireguard(), Read-only compatibility check used by every installer SSH test., Install the pinned official GOST Linux binary after SHA256 verification., Generate a private tunnel CA and distinct TLS server/client credentials. The CA… (+9 more)

### Community 25 - "SSH Protocol Probes"
Cohesion: 0.07
Nodes (22): {Client}, {createHash}, {StringDecoder}, {target}, ref_fs, ref_node_string_decoder, fs, ssh (+14 more)

### Community 26 - "Tunnel Inventory & Orchestrator"
Cohesion: 0.09
Nodes (25): collectTunnels(), deployRegisteredTunnel(), deployTunnel(), fs, path, pythonCommand(), ssh, {collectTunnels} (+17 more)

### Community 27 - "Network Map Visualization"
Cohesion: 0.09
Nodes (29): d3-geo, topojson-client, world-atlas, ConnectionLink, NetworkMap(), NetworkMapProps, bordersMesh, CITY_COORDINATES (+21 more)

### Community 28 - "QR & Tunnel Selectors"
Cohesion: 0.15
Nodes (21): ProfileQr(), QrModal(), ClientWireguardTunnelSelect(), TunnelProtocolRoutes(), download(), load(), refresh(), saveDefault() (+13 more)

### Community 29 - "Preparation Job"
Cohesion: 0.11
Nodes (20): re, atomic(), checked(), handle(), Launch or inspect one Ubuntu preparation job; requests contain source, never…, read_json(), status(), atomic() (+12 more)

### Community 30 - "Tunnel Lifecycle & Quota State"
Cohesion: 0.13
Nodes (26): apply_traffic_quota_state(), cancel_tunnel_creation(), commit_tunnel_creation(), inventory_key(), load(), local_tunnel_creation_targets(), local_tunnel_dependencies(), local_tunnel_health() (+18 more)

### Community 32 - "package.json Metadata"
Cohesion: 0.08
Nodes (26): author, description, main, name, private, type, version, autoprefixer (+18 more)

### Community 33 - "Dev Dependencies"
Cohesion: 0.07
Nodes (28): devDependencies, autoprefixer, canvas-confetti, d3-geo, dotenv, electron, electron-builder, esbuild (+20 more)

### Community 34 - "Client Journal Recovery"
Cohesion: 0.10
Nodes (22): fs, journal(), path, {publishSharedSubscription}, {randomBytes}, record, recoverDeletion(), rpc() (+14 more)

### Community 35 - "Live Tunnel Test Harness"
Cohesion: 0.08
Nodes (21): esbuild, ref_node_module, assert, esbuild, Module, path, test, assert (+13 more)

### Community 36 - "Cluster Inventory Tests"
Cohesion: 0.09
Nodes (19): ref_node_assert, ref_node_events, ref_node_test, assert, {collectServers}, test, assert, {configureInventoryCoordinator} (+11 more)

### Community 39 - "Creation Coordinator Tests"
Cohesion: 0.10
Nodes (4): CreationCoordinator, interrupted(), disconnected(), interrupted()

### Community 40 - "Community 40"
Cohesion: 0.19
Nodes (25): apply_clients(), apply_hysteria_clients(), apply_ssh_membership(), apply_wireguard_clients(), client_change_operation(), client_change_records(), collect_client_usage(), command() (+17 more)

### Community 41 - "Community 41"
Cohesion: 0.16
Nodes (15): atomic_write(), clear_journal(), decode(), deploy(), encode(), exclusive_access(), main(), Recoverable, fixed-module update of an already installed Sorna agent. (+7 more)

### Community 42 - "Community 42"
Cohesion: 0.16
Nodes (24): apply_ssh_daemon_options(), atomic_private_text(), audit(), authorize_coordinator(), authorize_inventory(), check_hysteria_listener(), configure_certificate_coordinator(), configure_inventory_peers() (+16 more)

### Community 43 - "Community 43"
Cohesion: 0.14
Nodes (22): cancel_coordinated_tunnel_creation(), cluster_tunnel_dependencies(), coordinate_certificates(), coordinate_tunnel_creation(), create_tunnel_from_request(), creation_coordinator_endpoints(), installation_access(), InstallationInProgress (+14 more)

### Community 44 - "Community 44"
Cohesion: 0.12
Nodes (18): crypto, freeDomain, fs, {isIP}, path, prepareDomains(), prepareServers(), redact() (+10 more)

### Community 45 - "Community 45"
Cohesion: 0.11
Nodes (13): http_server, struct, Actual Ubuntu Xray traffic, installed geodata, isolated loopback destinations., main(), rewrite(), port(), Real GOST TLS TCP/UDP loopback validation; no Ubuntu deployment implied., main() (+5 more)

### Community 46 - "Community 46"
Cohesion: 0.09
Nodes (16): ref_node_vm, assert, esbuild, path, test, vm, assert, fs (+8 more)

### Community 47 - "Community 47"
Cohesion: 0.11
Nodes (16): crypto, fs, {labProfile}, ssh, fs, {labProfile}, ssh, crypto (+8 more)

### Community 49 - "Community 49"
Cohesion: 0.14
Nodes (14): configureInventoryCoordinator(), rpc(), configureTunnelCoordinator(), {configureInventoryCoordinator,configureTunnelCoordinator}, {randomUUID}, registerLocked(), registerTunnel(), Fresh Tunnel Registration in Web Inventory (+6 more)

### Community 50 - "Community 50"
Cohesion: 0.10
Nodes (17): react-dom, App(), src_index, assert, esbuild, Module, path, React (+9 more)

### Community 51 - "Community 51"
Cohesion: 0.10
Nodes (15): typescript, assert, fs, test, ts, assert, fs, test (+7 more)

### Community 52 - "Community 52"
Cohesion: 0.14
Nodes (11): Eight real protocol paths in the disposable guest; public reachability excluded., external_http(), free_port(), main(), Real traffic using only a newly created account on the completed validation VM., ready(), run(), stop() (+3 more)

### Community 55 - "Community 55"
Cohesion: 0.15
Nodes (4): candidate(), InstanceWorkerTests, load(), RepeatableTunnelStage

### Community 56 - "Community 56"
Cohesion: 0.16
Nodes (12): clusterClients(), mergeClients(), {publishSharedSubscription}, {randomBytes}, syncClusterQuotas(), publishSharedSubscription(), assert, { clusterClients, mergeClients, syncClusterQuotas } (+4 more)

### Community 57 - "Community 57"
Cohesion: 0.15
Nodes (15): applyLocalOptions(), fs, localInfo(), managementLoginItem(), path, ref_node_path, fs, path (+7 more)

### Community 59 - "Community 59"
Cohesion: 0.16
Nodes (11): emit(), main(), prepare_clock(), Prepare every verified Ubuntu node before deploying VPN services. No…, run_preparation(), Reversible live activation and sniffing check on the explicit Ubuntu test host., Exercise real POSIX lock and lost stdout in an isolated /run directory; no apt…, digest() (+3 more)

### Community 61 - "Community 61"
Cohesion: 0.14
Nodes (15): jsqr, assert, decodeSvg(), esbuild, jsQR, key, load(), Module (+7 more)

### Community 62 - "Community 62"
Cohesion: 0.12
Nodes (14): ref_node_os, assert, fs, {journal,recoverDeletion}, os, path, test, assert (+6 more)

### Community 66 - "Community 66"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+7 more)

### Community 67 - "Community 67"
Cohesion: 0.13
Nodes (12): ref_electron_asar, {adminSession}, attempt, crypto, fs, path, ssh, crypto (+4 more)

### Community 68 - "Community 68"
Cohesion: 0.16
Nodes (14): attachCredentials(), fs, {isIP}, loadRegistry(), node, path, publicNode(), publicTarget (+6 more)

### Community 69 - "Community 69"
Cohesion: 0.14
Nodes (14): SSH over TLS Live Validation, Six Main-Server Protocols, stunnel4 TLS Wrapper for Private OpenSSH, TLS Protocols Live Validation, validate-tls-protocols.cjs and live-xray-tls-test.cjs, VLESS WS TLS (8443) and Trojan TLS (2053), ref_node_tls, ssh2 (+6 more)

### Community 70 - "Community 70"
Cohesion: 0.14
Nodes (14): archive, asar, checks, collect(), crypto, files, fs, packagedManifest (+6 more)

### Community 71 - "Community 71"
Cohesion: 0.14
Nodes (12): base, binary, checks, crypto, digest(), fs, installed, latest (+4 more)

### Community 73 - "Community 73"
Cohesion: 0.26
Nodes (11): allocate(), hostname(), {isIP}, {lookup}, updateDuckDns(), updateDynu(), validateIp(), ref_node_dns (+3 more)

### Community 74 - "Community 74"
Cohesion: 0.15
Nodes (11): desktop_tunnel_registration_bootstrapsource, desktop_tunnel_registration_registrysource, desktop_tunnel_registration_transactionsource, {bootstrapSource,registrySource}, fs, main(), ssh, crypto (+3 more)

### Community 75 - "Community 75"
Cohesion: 0.24
Nodes (7): api_token_matches(), api_token_status(), cluster_subscription_links(), Handler, login_client_address(), reserve_login_attempt(), session_policy()

### Community 80 - "Community 80"
Cohesion: 0.21
Nodes (4): RemovalCoordinatorTests, peer(), peer(), peer()

### Community 81 - "Community 81"
Cohesion: 0.21
Nodes (8): adminSession(), {adminSession}, fs, main(), ssh, {adminSession}, assert, {test}

### Community 82 - "Community 82"
Cohesion: 0.21
Nodes (8): {collectTunnels}, executeTunnel(), restartTunnel(), {deployTunnel}, {executeTunnel}, assert, {restartTunnel}, test

### Community 83 - "Community 83"
Cohesion: 0.20
Nodes (12): Automatic Multi-Server Inventory Registration, configureInventoryCoordinator, Certificate Coordinator SSH Validation, known_hosts Pinning & authorized_keys Format Fix, Client WireGuard Tunnel Selection, wgTunnelId WireGuard Connection Route, Completion Gaps and Current Status Report, Custom Inbound Create/Delete (Candidate) (+4 more)

### Community 84 - "Community 84"
Cohesion: 0.17
Nodes (12): Public Readiness Audit 2026-10-11, Demo REST API Token Finding (Math.random), Open Public Readiness Gates, REST API Validation 2026-10-11, POST /api/rpc Endpoint, Scoped Bearer API Token (hash-only, 30-day), Live Four-Stage Token Test, RFC 6750 Bearer Token Usage (+4 more)

### Community 85 - "Community 85"
Cohesion: 0.17
Nodes (12): Routing Matrix and Country Routing Validation, Round Robin Balancer (single member tested), Country Routing .ir/.ru Suffix Fallback, Xray Routing Matrix, Split/Local DNS (system resolver only), leastLoad burstObservatory Alignment, VMess Implementation Notes, settings.clients vs settings.users in Pinned Xray (+4 more)

### Community 86 - "Community 86"
Cohesion: 0.17
Nodes (12): build, appId, asar, directories, electronDist, files, npmRebuild, productName (+4 more)

### Community 88 - "Community 88"
Cohesion: 0.21
Nodes (3): CountryInventoryTests, data(), data()

### Community 92 - "Community 92"
Cohesion: 0.27
Nodes (10): apply_custom_xray_inbounds(), apply_xray_sniffing(), custom_xray_firewall_rule(), custom_xray_rules(), custom_xray_udp_rules(), recover_xray_inbound_change(), restore_custom_xray_firewall(), validate_proxy_inbound() (+2 more)

### Community 95 - "Community 95"
Cohesion: 0.27
Nodes (6): invokeNode(), selectNode(), assert, transport, {invokeNode,selectNode}, test

### Community 98 - "Community 98"
Cohesion: 0.22
Nodes (7): { contextBridge, ipcRenderer }, electron, {app}, fs, output, path, report

### Community 99 - "Community 99"
Cohesion: 0.22
Nodes (9): Implementation Status (2026-10-05), Xray RoutingService TestRoute Simulator, Windows to Ubuntu Provisioning Contract, Narrow Electron IPC Bridge (credentials in memory only), Xray-core v26.3.27 (pinned SHA256), VLESS REALITY Live Traffic Test (cloudflare target), IPC Trust Boundary (trusted(event) sender check), Protocol Release Sources in Installer (fa) (+1 more)

### Community 100 - "Community 100"
Cohesion: 0.22
Nodes (9): Honest Telemetry Principle (no invented metrics), Protocol Enable/Disable Lifecycle with Rollback (Xray, WireGuard, SSH TLS), Production Readiness Requires Real Disposable Ubuntu Test, Account Inbound Selection Capacity (fa), 67-Entry Account Protocol Cap (64 Xray + WireGuard + 2 SSH), Comprehensive Engineering Audit & Production Readiness Report, Protocol-Honest Device and Session Limits, Real Help Center Diagnostics (runDiagnostics RPC) (+1 more)

### Community 101 - "Community 101"
Cohesion: 0.22
Nodes (9): Inbound Traffic Preservation on Apply (fa), Usage Counter Archive Before Xray Restart, Live Ubuntu Installation Test (2026-10-09), Automatic Quota/Expiry Enforcement Test, WireGuard Network Namespace Test, XRAY_LOCATION_ASSET Missing Env Bug, Local Validation Checkpoint (2026-10-09), apt-get --error-on=any Update Handling (+1 more)

### Community 102 - "Community 102"
Cohesion: 0.22
Nodes (9): Shadowsocks/Hysteria Protocol Completion and Routing, 3x-ui / Sanaei Reference (no code copied), Defer Full Acceptance Tests to End, Hysteria2 Service Integration (app/v2.13.0), Hysteria Prepared/Committed Recovery Journal, Hysteria Traffic Stats API Integration, Hysteria MIT License, Bundled Hysteria Asset README (+1 more)

### Community 103 - "Community 103"
Cohesion: 0.22
Nodes (9): scripts, build, clean, desktop, dev, lint, package:win, preview (+1 more)

### Community 104 - "Community 104"
Cohesion: 0.36
Nodes (7): endpoint(), hysteria_config(), hysteria_uri(), Native protocol configuration helpers; no installation side effects., shadowsocks_uri(), shadowsocks_user(), validate_shadowsocks_key()

### Community 105 - "Community 105"
Cohesion: 0.22
Nodes (5): assert, history, payload, {runProvisioningJob}, test

### Community 106 - "Community 106"
Cohesion: 0.22
Nodes (7): assert, esbuild, Module, path, React, {renderToString}, test

### Community 107 - "Community 107"
Cohesion: 0.22
Nodes (7): assert, compiled, esbuild, Module, path, root, test

### Community 111 - "Community 111"
Cohesion: 0.22
Nodes (8): assert, esbuild, Module, path, React, {renderToStaticMarkup}, test, vm

### Community 112 - "Community 112"
Cohesion: 0.22
Nodes (7): assert, esbuild, Module, path, React, {renderToString}, test

### Community 113 - "Community 113"
Cohesion: 0.29
Nodes (8): AGENTS.md Engineering & Safety Rules, IPC Trust Boundaries, Test & Verification Baselines, IPC Interface window.sornaDesktop, PROJECT_STATUS.md Task Tracker, Multi-Node Quota Pooling, Verdict: READY WITH EXPLICIT LIMITATIONS, Reset Server Locks (sorna:reset-server-locks IPC)

### Community 114 - "Community 114"
Cohesion: 0.25
Nodes (8): Unavailable Stats Shown as Dash (not zero), Web Panel Multi-Server and Tunnel Visibility Fix, getLocalServerInventory (avoid double counting), Read-only Forced-Command Inventory SSH Key, Two-Host Tunnel Scenarios (standard/reverse), Web Tunnel Edit Fix, editEntryId vs selectedEntryId Bug, Tunnel Forced-Command SSH Allowlist

### Community 115 - "Community 115"
Cohesion: 0.29
Nodes (7): assert, crypto, esbuild, Module, path, service(), test

### Community 116 - "Community 116"
Cohesion: 0.43
Nodes (6): free_port(), main(), Real create/delete RPC, owned firewall and traffic in a disposable guest., rejected_creation_preserves_state(), rule_present(), write_module()

### Community 124 - "Community 124"
Cohesion: 0.25
Nodes (6): assert, fs, profileExport, {protocolTunnels,tunnelReady,connectionExports}, test, ts

### Community 125 - "Community 125"
Cohesion: 0.29
Nodes (7): Transactional Server Operations Rule, Two-Phase Journals (client-journal.cjs), applyCustomXrayInbounds, Firewall Rules Owned by sorna-xray:tag, Custom Inbound Implementation Progress, Real-Protocol Inbound Registry (not name-prefix based), Registration flock Lock & tunnel-registration-pending.json Recovery Record

### Community 126 - "Community 126"
Cohesion: 0.38
Nodes (7): WireGuard Readiness Check Before Account Creation, WireGuard Interface Pre-Check Before Account Creation, Architecture & Component Boundaries, Electron Desktop Shell (main.cjs / preload.cjs), Managed Services (Xray-core, WireGuard, OpenSSH, Stunnel, GOST), React Frontend (Wizard / Windows Manager / Web Admin), Remote Python Control Plane (control_plane.py)

### Community 127 - "Community 127"
Cohesion: 0.29
Nodes (7): Tunnel Mutual-TLS Certificate Renewal, Tunnel Selection for Inbounds (fa), Inbound Connection Route / Tunnel Selector, Installer Runtime Module Bundle (fa), fsync Journal Crash Recovery for Module Replacement, Five tunnel_* Modules Shipped in Install Payload, Tunnel Orchestration & Rollback (tunnel-orchestrator.cjs)

### Community 128 - "Community 128"
Cohesion: 0.29
Nodes (7): Initial Domain DNS Timeout (fa), 10-Second DNS Verification Timeout in free-domain.cjs, Free Domain sorna-IP.a-i.sh Naming, Real Certbot HTTP-01 Certificate Issuance, Panel Domain Connectivity Check (fa), Panel Domain Migration to a-i.sh, sslip.io Wrong DNS Answer Finding

### Community 129 - "Community 129"
Cohesion: 0.33
Nodes (7): Installation Start with Domain and Workspace (fa), /root/sorna vpn Installation Workspace, Ubuntu Preparation Recovery After SSH Loss (fa), installation-start.cjs Status Polling and Reconnect, preparation_job.py Detached systemd-run Job, Protocol Install Recovery (fa), Detached systemd Per-Node Install with Per-Operation Status File

### Community 130 - "Community 130"
Cohesion: 0.29
Nodes (7): Installer Runtime Bundle (five tunnel modules), Tunnel Dependencies Before Removal, getTunnelDependencies RPC, Tunnel Removal Validation, Coordinated Two-Node Tunnel Teardown with Recovery, tunnel_config Missing protocol_transports Defect, Two-Sided Tunnel Edit with Restore and Recovery Record

### Community 131 - "Community 131"
Cohesion: 0.29
Nodes (7): sing-box and Clash/Mihomo Export of ss/hysteria2, Shadowsocks-2022 (AES-128/256 multi-user), Shadowsocks UDP Health Check, UDP Socket Ownership by Xray PID Check, Xray Protocol Selection Tab, applyCustomXrayInbounds with Revision, SOCKS5, HTTP and Dokodemo Custom Inbounds

### Community 132 - "Community 132"
Cohesion: 0.29
Nodes (7): nsis, allowToChangeInstallationDirectory, createDesktopShortcut, include, oneClick, perMachine, shortcutName

### Community 133 - "Community 133"
Cohesion: 0.33
Nodes (6): apply_shared_certificate(), activate(), _coordinate_certificates(), coordinator_peer_rpc(), export_shared_certificate(), shared_certificate_state()

### Community 134 - "Community 134"
Cohesion: 0.29
Nodes (4): fs, main(), {spawnSync}, ssh

### Community 135 - "Community 135"
Cohesion: 0.33
Nodes (6): assert, esbuild, loadRoutingService(), Module, path, test

### Community 139 - "Community 139"
Cohesion: 0.33
Nodes (6): Current Readiness 2026-10-11, Fresh Ubuntu 24.04 Current-Release Install PASS, Current Delivery Status 2026-10-13, Independent Preparation Tracking & Completion Evidence Guard, Fresh Ubuntu 24 Install Validation, Three-Protocol Traffic Test (REALITY, SSH, WireGuard)

### Community 140 - "Community 140"
Cohesion: 0.33
Nodes (6): Installed Windows Setup Validation (fa), Real Admin Session Authentication Test (admin-session.cjs), Installer Clock Sync Prerequisite (fa), prepare_clock NTP Synchronization Step, Installer / Manager / Web Panel Separation (fa), Sorna Manager.exe Separate Management App

### Community 141 - "Community 141"
Cohesion: 0.33
Nodes (6): Tunnel Exit Loop Rejection, Persistent Tunnel and Protocol Connection Routes, germany-main-standard Tunnel, Tunnel Service Restart=always Policy, WireGuard Tunnel Selector Placement, Client Private IP (automatic) vs Public Tunnel Ingress

### Community 142 - "Community 142"
Cohesion: 0.33
Nodes (6): getClientProfileBundle Profile Source, VMess Tunnel and gRPC Output, gRPC Transport Export for Clash/sing-box, protocolTypes Mapping for Custom Tags, Exit Server Stage Target Re-validation Guard, VMess Link Base64 Rewrite for Tunnel (only add/port)

### Community 143 - "Community 143"
Cohesion: 0.53
Nodes (5): change_wireguard_port(), exists(), restore_rule(), restore_runtime(), rule()

### Community 144 - "Community 144"
Cohesion: 0.33
Nodes (5): fs, main(), walk(), path, ssh

### Community 145 - "Community 145"
Cohesion: 0.33
Nodes (5): collect(), crypto, fs, path, ssh

### Community 146 - "Community 146"
Cohesion: 0.33
Nodes (4): fs, main(), path, ssh

### Community 147 - "Community 147"
Cohesion: 0.33
Nodes (5): crypto, fs, path, ssh, walk()

### Community 153 - "Community 153"
Cohesion: 0.40
Nodes (5): Honest Telemetry & Diagnostics Rule, Country Routing Blank Page Fix, Country Cards with GeoIP/GeoSite Warning State, DNS Settings and Real Validation, configureDns + getGlobalDns Read-Back Confirmation

### Community 154 - "Community 154"
Cohesion: 0.40
Nodes (5): Distributed Client Edit/Delete Recovery Journal, Revision Hash Compare-and-Swap Edit Protection, Free Managed Domain Fix (fa), managed-domain-pending.json Install Recovery, 2-Phase Client Journal (client-journal.cjs)

### Community 155 - "Community 155"
Cohesion: 0.40
Nodes (5): dependencies, qrcode.react, ssh2, tweetnacl, zod

### Community 156 - "Community 156"
Cohesion: 0.40
Nodes (5): README (Sorna VPN UI), Browser Preview Prototype (simulated backend), Windows Installer with SSH Provisioning, Ubuntu Readiness 2026-10-05, Experimental Release (not verified production)

### Community 157 - "Community 157"
Cohesion: 0.40
Nodes (4): fs, main(), connect(), ssh

### Community 163 - "Community 163"
Cohesion: 0.67
Nodes (4): Free Domain and Real TLS, HTTP-01 ACME Let's Encrypt Issuance for IP-based DNS, Auto-Resolving Free Domain Providers (a-i.sh, nip.io, traefik.me), Web Panel TLS Disabled By Default

### Community 164 - "Community 164"
Cohesion: 0.50
Nodes (4): Main Certificate Redistribution to Nodes, Public Cluster Metadata Persistence (no secrets), Add Server from Multi-Location (fa), Fingerprint-Verified SSH Node Registration (paramiko)

### Community 173 - "Community 173"
Cohesion: 0.67
Nodes (3): index.html (Vite entry, Sorna VPN), Vazirmatn / Plus Jakarta Sans / JetBrains Mono Font Stack, src/main.tsx React Entry

## Knowledge Gaps
- **783 isolated node(s):** `fs`, `path`, `{randomBytes}`, `{z}`, `{publishSharedSubscription}` (+778 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1455 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **76 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Shared UI Components` to `package.json Metadata`, `Desktop UI Screens & Props`, `App Shell & Installer UI`, `Certificates & Managed Domain`, `Xray Clients & Inbound UI`, `Community 106`, `Routing Config Managers UI`, `Community 111`, `Community 112`, `Community 50`, `Network Map Visualization`, `QR & Tunnel Selectors`, `Community 61`?**
  _High betweenness centrality (0.104) - this node is a cross-community bridge._
- **Why does `ssh2` connect `Community 69` to `package.json Metadata`, `SSH Protocol Probes`, `Cluster Preflight & Validation`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Why does `ProvisioningTests` connect `Provisioning Python Tests` to `Community 161`, `Python Stdlib Imports (A)`, `Community 171`, `Community 177`, `Community 178`, `Community 183`, `Community 184`, `Community 185`, `Community 186`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **What connects `fs`, `path`, `{randomBytes}` to the rest of the system?**
  _783 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Desktop UI Screens & Props` be split into smaller, more focused modules?**
  _Cohesion score 0.03359858532272325 - nodes in this community are weakly interconnected._
- **Should `Provisioning Python Tests` be split into smaller, more focused modules?**
  _Cohesion score 0.020618556701030927 - nodes in this community are weakly interconnected._
- **Should `App Shell & Installer UI` be split into smaller, more focused modules?**
  _Cohesion score 0.06487341772151899 - nodes in this community are weakly interconnected._