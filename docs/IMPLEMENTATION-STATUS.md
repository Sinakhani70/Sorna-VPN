# Implementation status — 2026-10-05

This work adds real Windows → SSH → Ubuntu provisioning to the supplied React UI. It is not yet a complete production VPN platform. No server deployment has been performed; the owner will test Ubuntu later.

Durable edit/status recovery source added, pending final debugging: guarded edits save the prior account and changed-field list in root-private node recovery state before applying changes. Windows journals edit/status operations using only public endpoint IDs and revision hashes. Reconnection rolls back applying-phase edits through their matching records or retries commit-phase cleanup. Recovery restores only the changed fields, preserves unrelated current state, keeps expired accounts disabled, and writes a unique restored-operation marker for idempotent retry rather than reverting the revision to an old value. Newer edits prevent recovery; seven-day retention and 1000-record limits bound node backups. Native synchronous rollback uses the same recovery path as crash recovery. Durable create recovery, manual resolution of irrecoverable journals, browser federation and final debugging remain incomplete. Previously reported tests do not validate these new changes.

Durable deletion coordinator journal source added, pending final debugging: before cluster deletion Windows writes a strict, bounded atomic journal containing only client/node/operation IDs, prior revision hashes and public SSH endpoints. Applying-phase recovery restores missing accounts from their node-side deletion records; committing-phase recovery retries record cleanup without recreating deleted accounts. Recovery verifies every node's SSH identity and saved endpoint before action. Successful synchronous recovery/commit clears the journal; incomplete work remains pending across restarts and is retried after SSH reconnect and before subsequent client mutations. Main-server switching and installation are refused while the journal remains unresolved. A native single-instance lock prevents two local coordinators from overwriting the same journal. No client secrets are persisted on Windows. Durable create/update recovery, expired/irrecoverable record resolution, broader browser federation and final debugging remain incomplete. Earlier successful tests do not validate this source.

Distributed deletion recovery source added, pending final debugging: guarded node deletion saves the exact prior account in a root-private recovery record owned by its operation ID, before touching SSH or protocol state. Failure on another node restores deleted accounts from matching records and checks the returned account identity/status; a newer account prevents restoration. Accounts that expire during recovery are restored as expired rather than unlocked. Successful cluster deletion discards each node's recovery record; cleanup failures are reported separately from deletion failure. Remaining records expire after seven days and are pruned by the agent's thirty-second maintenance loop. Records are capped at 1000 pending deletions. This retains client credentials only in root-private server recovery state until commit/expiry, never in the Windows registry. Durable coordinator crash recovery, final regression/debugging and real Ubuntu verification remain incomplete.

Concurrent client-edit protection source added, pending final debugging: real client inventories now carry a digest of stored account state. Cluster update/status/delete sends the observed revision and a unique operation ID; the node checks the revision under its state lock before touching accounts/services. Each update writes an operation marker, including ordinary web updates. Distributed update/status recovery reads current state, skips nodes that retain their original revision, and refuses to revert a newer edit or another operation. Recovery uses the current revision as a compare-and-swap guard and verifies target values afterward. This supports ambiguous lost acknowledgements without blindly overwriting later edits. Native argument counts are bounded. Distributed deletion recovery, transaction persistence across coordinator crashes and final validation remain incomplete; no previous passing-test result covers this new source.

Client update/status recovery code added, pending final debugging: the Windows coordinator records each attempted node before RPC, restores changed fields in reverse order after failure and verifies restored values from real inventory. Unsupported cluster update fields are rejected before connections. Remote node-level update/deletion now snapshots its client state and includes SSH locking plus protocol application/persistence in the recovery boundary. Recovery failures identify affected nodes explicitly. Distributed deletion recovery, concurrent-edit conflict protection and relocation remain incomplete; earlier passing-test counts do not cover these changes.

Shared client code added in the implementation phase, not yet validated: Windows verifies every selected node identity and reads its real client inventory before mutation. New cluster accounts use one validated shared ID with independently generated per-location credentials and profiles; unspecified placement defaults to main, while explicit placement selects installed nodes. Creation failure attempts cleanup on every attempted node and reports incomplete cleanup. Get/update/status/delete routes act across the account's actual installed locations, with partial attempts identified on failure. Aggregate rows preserve each node's real profile/SSH endpoint, union protocols and flag conflicting name/status/expiry as diverged. The existing all-profile download includes each location's Xray links, WireGuard configuration and SSH details without changing the dialog layout. Server-local accounts now report the actual node ID. Full atomic update/deletion recovery, relocation/import of existing accounts, browser-panel federation, common subscription serving and quota/device/session enforcement remain incomplete. No final tests or Windows rebuild have been performed for this new source.

Public certificate redistribution code added on 2026-10-06, not yet validated: Windows connects and verifies all stored node identities and certificate ownership/domain before exporting the main PEM/key into memory. Only identified additional nodes marked certificateManagedBy=main may accept it. The receiver validates trusted chain, server purpose, hostname, expiry and matching key before private file replacement, tests Nginx/Xray configuration and activates affected TLS services. Local failures restore previous files and services; cross-node failures report which nodes already updated rather than claiming cluster-wide rollback. Hourly connected-session maintenance compares fingerprints and distributes changed material. Manual main certificate renewal reconciles reachability/pending distribution before renewal and distributes afterward, reporting failures. Additional nodes reject local Certbot renewal of a main-owned certificate. This remains dependent on Windows being open and all SSH credentials being available; autonomous Ubuntu coordination and end-to-end verification remain missing. Existing successful test counts predate these changes.

Tunnel certificate renewal source has been added, pending final debugging. The Windows coordinator inspects both current generations, certificate expiry and identical forwarding metadata before preparing fresh mutual-TLS credentials through the existing two-sided deployment transaction. Automatic checks run hourly while the app is open and both SSH credentials are present, renewing within thirty days of expiry; a narrow manual RPC is also available. New generations are persisted only after both health checks; registry write failure triggers deployment recovery. Activation rejects an unexpected previous generation. Root-side operations are serialized with a bounded Linux flock, and a rejected activation without a recovery snapshot is treated as a no-op during restore unless its generation is actually active. Native installation/mutation/exit controls respect maintenance state, and redacted maintenance success/failure records appear in panel logs. This is not unattended server-side renewal: closing Windows or withholding a node's SSH credentials stops coordination. Main public ACME certificate redistribution, server-side renewal, all remaining feature gaps and final testing remain incomplete. Earlier test counts do not validate these new changes.

Public cluster persistence has been added in the implementation phase, pending final debugging: the Windows user-data registry stores strict allowlisted node/SSH endpoint metadata, protocol ports and tunnel generations using a temporary-file rename. Passwords and private keys are excluded explicitly. On restart it restores metadata, while each node requires a successful verified SSH test to attach credentials in memory. Main management is established only by a main-node SSH test; saved secondary nodes and tunnel entries are checked against actual installed identities before credentials are attached. Read-only Ubuntu preflight exposes only nodeId and tunnel presence in addition to existing OS checks, never its credential-bearing settings. Corrupt/oversized registries are rejected. This does not implement browser-panel federation, shared users or certificate coordination, and is not included in previous passing-test counts. Installer multi-node validation remains gated.

Implementation phase requested by owner: complete missing executable paths before final debugging. The following new routing work has not yet been validated and is not included in earlier passing-test counts. The routing simulator now calls the installed Xray RoutingService/TestRoute over a loopback-only gRPC API, using the v26.3.27 RoutingContext wire schema and exact installed client email IDs. Ubuntu dependencies include python3-grpcio/python3-protobuf. Reinstallation enables the API and a final explicit route to the first outbound, matching the prior implicit fallback and allowing the core to return a route for unmatched inputs. Native RPC and asynchronous simulator UI are wired; unavailable rule trace, priority and latency are identified instead of invented. The API is protected by an OUTPUT owner rule allowing root connections only, reapplied before service startup; actual Linux firewall enforcement and real core RPC execution await final debugging. Existing externally configured API listeners are rejected unless loopback, and the API outbound tag is reserved against user outbound collisions. Country dataset installation, all other report gaps, final integration tests and Windows packaging remain unfinished.

Latest source checks: 20 Node tests and TypeScript pass; the previous full Python run passed 120 tests and five tunnel deployment tests pass after the latest restart change. Windows artifacts have not been rebuilt for the latest cluster and tunnel modules.

Two-sided tunnel restart is now exposed through native RPC: SSH and current generation/mode/side are checked on both nodes before any restart, then the relay server and connecting side restart in order, and both health responses must match the installed generations. Connections close on success or failure; partial attempts are reported explicitly rather than claiming rollback or success. The remote restart checks that the requested generation is still current and owned before invoking systemd. Tunnel probing uses a separate read-only health operation; the former fixed 38ms success message was removed. Unsupported add/edit/remove forms cannot alter local tunnel state while in live mode. Native Windows-session restart and probes still require actual Ubuntu validation; persistent and browser cluster management remain incomplete.

Live Windows-session tunnel inventory now queries both nodes over verified SSH and requires matching mode, side and installed generation, listening ports, service health and client-side mutual TLS before reporting healthy. One unavailable or mismatched node degrades the tunnel; both unavailable nodes produce offline. No latency, packet loss, jitter, throughput, uptime or recent-handshake telemetry is invented. Existing tunnel cards and topology retain their layout and display unavailable measurements as dashes. This is relay service/TLS health, not proof of an end-to-end VPN session. Persistent discovery, browser-panel inventory, restart integration and certificate renewal coordination remain incomplete.

Node restart now resolves the selected installed node before opening SSH and sends its actual node ID. Unknown IDs cannot fall back to restarting the main node. Remote restart accepts only its persisted local node identity. Only the main-server SSH test may establish the main management connection; testing an additional location or tunnel entry leaves that connection unchanged. Tunnel rollback rejects recovery of an older generation while a newer generation is current, before changing service or firewall state. Existing tunnel controls retain their layout; explanatory text now describes actual connection directions and mutual TLS without claiming guaranteed DPI avoidance.

Multi-location and tunnel installation remain gated while renewal coordination, persistent cluster discovery, shared client management and live tunnel inventory are incomplete. Successful fixture and localhost tunnel tests do not establish Ubuntu deployment readiness.

## Implemented

- Electron Windows packaging with sandboxed renderer and a narrow preload bridge.
- SSH password/private-key authentication, explicit first-use host fingerprint confirmation, pinning and changed-key rejection. Credentials stay in memory.
- Review-driven installation, validation before connection, effective protocol ports and real progress/failure logs. The completion screen cannot bypass installation.
- Ubuntu 22.04/24.04 amd64/arm64 checks; root or passwordless sudo; apt update/upgrade without distribution upgrade or automatic reboot; unattended security updates.
- Official Xray v26.3.27 with pinned SHA256 for both architectures; VLESS REALITY, VLESS WebSocket TLS and Trojan TLS.
- Kernel WireGuard, generated keys, scoped NAT and peer updates.
- Dedicated OpenSSH listener and Stunnel TLS. Existing administration SSH configuration is retained. BadVPN/Dropbear are not installed; SSH transport is TCP, with UDP available through Xray/WireGuard.
- Plain DNS and optional DoH/DoT via official dnsproxy v0.86.0 with pinned release SHA256.
- ACME certificates through Certbot, Nginx panel and local Python control plane, password hashing, session cookies, JSON request requirements and login rate limits.
- Client CRUD for installed protocols, live profile generation, subscription links and expiration enforcement. Quota/device/session enforcement is not implemented and nonzero limits are rejected.
- Real local service/listener/agent health checks; cloud firewall and end-to-end client checks remain external.
- Existing visual layout and CSS source preserved; installer behavior, port labels, logs and completion text changed to reflect actual operations.

## Explicitly incomplete

- Multi-location orchestration and standard/reverse relay tunnels. Enabled selections are rejected before installation.
- Full connection of advanced Xray/WireGuard/SSH configuration editors, country-routing presets, routing simulation, managed-domain provider workflows. Some of these panel screens still use prototype services.
- Complete traffic/device/session accounting and quota enforcement. Unavailable metrics must not be considered production telemetry.
- Signed distribution, automatic desktop update and Ubuntu end-to-end deployment validation.
- Installer rollback is limited: original files have backups; apt changes and completed service steps are not automatically undone. Partial installs have an ownership marker and can be retried after inspection.
- ACME currently expects a fresh Ubuntu Nginx setup and a public domain resolving to the server. An existing unmanaged Nginx setup is rejected.

## Local validation

- 8 Node tests passed, including a real loopback SSH server, host verification, remote exit errors, input rejection and port collision allocation.
- 40 Python tests passed, including an actual local HTTP server, authenticated access, credential rotation, rate limiting, configuration backups and template checks.
- TypeScript and Python syntax checks passed during implementation; final package validation is recorded separately.
- No Ubuntu server was available. Mocked configuration tests do not prove deployed services work.
- All three generated Xray configurations passed `xray run -test` using the official Windows Xray 26.3.27 binary and a temporary local TLS certificate. Xray emitted deprecation warnings for WebSocket and Trojan; this check did not start a service or validate Linux networking.
- The packaged Windows app launched successfully, exposed the expected preload methods, rendered React, and kept Node.js unavailable to the renderer. It opens the nine-step installer. A screenshot was captured. Silent per-user installation through the actual NSIS installer and execution of the installed app passed. The interactive wizard was not exercised.
- Step-one desktop autostart and shortcut selections now call native Windows functions; the installed path is displayed. A local TUN driver is not required for server provisioning and that option is disabled.

## Run and build

```text
npm ci
npm run test
python -m unittest discover -s tests -p "test_*.py"
npm run desktop
npm run package:win
```

`artifacts/windows/` contains the unsigned Windows installer. `README.md` describes the original browser preview; use the Windows application for real SSH provisioning. Official references and the installer contract are in INSTALLER-CONTRACT.md.


Certificate metadata now reads the installed PEM certificate, checks its hostname and validity dates, and supports scoped Certbot renewal through the authenticated control plane. Three additional tests cover missing certificates, invalid hostnames and path traversal rejection. Real ACME renewal remains unverified without a server.


Installed Xray protocols can now be disabled and re-enabled from the protocol preset controls. Listener configuration and assigned clients are preserved; failed service restart restores the previous configuration and protocol state. WireGuard/SSH toggles still reject unsupported operations. These lifecycle operations have local regression coverage, not Ubuntu runtime proof.

The official Windows Xray 26.3.27 binary also accepted the zero-listener configuration used when all Xray protocols are disabled (`run -test`); this does not verify Linux service lifecycle.

The Xray inbound screen now loads actual active/disabled listener configuration and service status via authenticated RPC. It no longer reports successful application of unsupported advanced settings in live mode. Live inbound data is kept in memory and excluded from prototype localStorage persistence. Advanced editing remains incomplete.


Installed Xray listeners now support applying enabled state and sniffing options with official core validation, service health checks and rollback of configuration/state files. Managed clients, ports, transports, keys and listener additions/removal still require migration support and are rejected explicitly. REALITY display recognizes the current target field. Subscription URLs now follow panel HTTP/TLS selection and bracket IPv6 hosts. Four new regression tests cover these changes.

The combined REALITY/WebSocket/Trojan configuration with enabled sniffing and routeOnly passed the official Xray 26.3.27 configuration validator; deprecation warnings remain for WebSocket and Trojan.

The WireGuard screen now reads installed interface configuration and real wg dump peer counters, endpoint and latest handshake. Recent handshakes indicate activity; latency is unavailable. Live keys/state are kept in memory, not prototype localStorage. Interface/peer editors and session-kill actions remain incomplete and show an explicit message. Accounts can be managed through the implemented Clients operations. Uninstalled WireGuard returns no example interfaces or keys.

WireGuard profile downloads now return the exact server-generated client profile and the installed server configuration, avoiding prototype IPv6 routes, endpoint parsing and MTU defaults.

Windows NSIS installation validation: installer exit 0, installed-app smoke exit 0, React rendered with Node.js unavailable to the renderer. The temporary installation was uninstalled; its executable and uninstall registry entry were removed. The previous Start Menu shortcut was restored byte-for-byte The NSIS uninstaller unexpectedly removed the existing Desktop shortcut despite installation using --no-desktop-shortcut. It was recreated from the previous Start Menu shortcut backup; the original Desktop shortcut bytes were not preserved or verified. Evidence is in artifacts/windows/installed-validation/. No Ubuntu connection occurred.


The installer and native shortcut action now use the distinct shortcut name Sorna VPN Provisioner to avoid collisions with existing Sorna VPN shortcuts. This changes shortcut labeling only, not the application UI.
Final corrected package was silently installed again with the distinct Provisioner shortcut name: installer exit 0, installed app smoke exit 0, React rendered without Node exposure, desktop and Start Menu shortcuts created. After uninstall, the test executable, uninstall registration and test shortcuts were absent; the recovered prior Sorna VPN shortcuts matched their pre-retest SHA256 hashes. Final evidence: artifacts/windows/installed-validation/final/.

SSH panel now reads actual dedicated OpenSSH configuration, service health, managed client accounts and authenticated child processes/sockets. Admin SSH sessions are excluded; per-session TLS transport attribution and traffic limits remain unavailable. Prototype Dropbear/BadVPN/WebSocket success actions are blocked in live mode. TLS-only installations bind the backing OpenSSH listener to loopback; profiles show the TLS port/SNI and do not advertise plain OpenSSH against a TLS port. This has local tests, not Ubuntu runtime proof.


SSH disable/delete/expiry now locks and expires the managed account and requests termination of that user's existing processes. Re-enable clears account expiry. Administrative usernames are rejected before any command; expired profiles cannot be re-enabled. Four additional local regression tests cover account locking, namespace checks, re-enable behavior and refusal to unlock expired profiles. Real PAM/public-key/session termination behavior remains unverified on Ubuntu.



Panel controls now restart only installed VPN units (Xray, WireGuard, dedicated OpenSSH/stunnel), with Xray/OpenSSH configuration checks and service health checks. The host is not rebooted and administrative sshd is not targeted. SSH session termination checks managed username, UID and process title, then signals a Linux pidfd handle to avoid PID reuse races. Four local regression tests cover restart scope, invalid configuration, session ownership and administrative UID rejection. These operations remain unverified on a real Ubuntu server.


Client creation now completes profile generation before creating an OS SSH account. Password setup or service application failures trigger cleanup of only the newly created account, restoration of the previous service client set and client database. Account-name collisions never lock/delete the existing OS user. Incomplete recovery is reported as failure. Four regression tests cover these paths; they exposed and fixed a local re-import scope error in the RPC function. Linux service/account rollback remains unverified without Ubuntu.


Service-health reads now cover WireGuard, dedicated OpenSSH/stunnel and encrypted DNS in addition to Xray/Nginx/control plane. All installed units are checked, even when an earlier unit is inactive. The Server Probe action was incorrectly bound to restart; it now only reads server status. A rendered AppProvider regression test confirms the live probe issues getServers RPC and no mutation. Two Python tests cover installed-unit selection and non-mutating health checks.


Panel session timeout now persists in root-only authentication state, sets both server expiry and cookie Max-Age, and invalidates previous sessions across SSH/web processes when authentication policy changes. Reinstall preserves a valid timeout. Invalid timeout values are rejected before credentials are written. Saving credentials with the unchanged installed panel port is permitted; port migration remains incomplete. Settings UI now displays rejected-save errors and retains password inputs on failure. Four HTTP regression tests cover expiry boundary, cross-process invalidation, validation and unchanged-port saves. Local suite: 44 Python and 8 Node tests; no Ubuntu runtime proof.

Panel access reads now return the installed username, management port, TLS selection and session timeout through authenticated HTTP/SSH RPC. Password hashes and salts are not returned. The settings form synchronizes after the asynchronous response; successful mutations update its context state. One HTTP test covers authorization, actual values and absence of authentication secrets. Local suite: 45 Python tests and 8 Node tests.

DNS settings now load from persisted server state through authenticated RPC and synchronize the existing settings form after asynchronous reads. DNS service checks include the encrypted proxy only when selected. Active services are reported as untested until a resolution test, not as proof of successful DNS resolution; stale latency values are removed. Two local tests cover actual saved values, degraded encrypted DNS and system defaults. Local suite: 47 Python tests and 8 Node tests; actual Ubuntu DNS behavior remains unverified.

DNS mode transition now disables and stops the owned encrypted proxy when system/plain DNS is selected. Plain DNS resolution is checked before disabling it. Failure recovery restores its previous enablement setting. Added a local regression test for command order and owned-unit scope. 48 Python tests pass; the Windows installer has not yet been rebuilt for this latest provisioner change.

The Windows installer has now been rebuilt with the latest DNS mode-transition fix. Packaged provision.py, control_plane.py and desktop/main.cjs were compared byte-for-byte to current sources and matched. TypeScript and Vite build passed. This verifies package content, not deployment to Ubuntu.

WireGuard protocol toggle now controls only wg-quick@sorna0 with enable/disable --now and a health check on enable. Failed activation restores the prior disabled state. Disabled WireGuard is excluded from service-health and generic restart operations, while client changes still update its persisted peer configuration without attempting live sync. Reinstall retains disabled state after writing settings. Two new local tests cover lifecycle and failed activation recovery. Latest changes are not yet in the Windows installer; Ubuntu runtime remains unverified.

Reinstall now avoids enabling the WireGuard unit when its persisted protocol state is disabled. Provisioning health also excludes that disabled unit. Added a local regression for reinstall health; 51 Python tests pass. Ubuntu runtime remains unverified.

Windows package build completed with the WireGuard lifecycle and reinstall corrections; packaged Python sources match current files byte-for-byte.

WireGuard lifecycle recovery now attempts service and settings restoration independently, verifies reactivated service health, and reports incomplete recovery explicitly. Audit-write failures also roll back the lifecycle change. Two local regression tests cover recovery failure and audit-write failure. Latest source change is not yet included in the Windows installer.

Windows installer rebuilt with WireGuard recovery hardening. Packaged provision.py, control_plane.py and desktop/main.cjs match current sources byte-for-byte. TypeScript and frontend build passed. Latest local Python suite passed 53 tests; real Ubuntu runtime and advanced panel scope remain incomplete.

WireGuard client profile generation now derives the server public key from its root-only persisted private key using wg pubkey, rather than requiring an active interface. A local regression verifies profile creation while the protocol is disabled and absence of wg show/service activation commands. Latest change is source-only until the next Windows packaging step.

WireGuard profiles now use configured custom/primary/secondary DNS addresses, excluding server-local loopback and unspecified addresses. No DNS override is emitted if none is configured. Existing offline-profile regression checks this behavior. 54 Python tests and TypeScript/frontend build passed. Windows installer rebuilt with current profile changes; Ubuntu runtime unverified.

SSH TLS protocol activation now controls only sorna-stunnel, retaining the dedicated backing OpenSSH listener and administrative SSH. It uses the same checked lifecycle and recovery path as WireGuard. Disabled TLS wrappers are excluded from restart/health checks and are not started during reinstall. Two local tests verify exact unit scope and disabled-unit reinstall behavior. These source changes are not yet in the Windows installer; real Ubuntu behavior unverified.

Windows installer rebuilt including SSH TLS lifecycle control. Packaged Python sources match current files byte-for-byte. TypeScript and frontend build passed. Latest Python suite passed 56 tests; Ubuntu runtime remains unverified.

Routing investigation: RoutesScreen uses routingService's separate localStorage active/draft/outbound/balancer catalogs rather than AppContext routes. Backend getRoutes now maps actual installed Xray rule order, actions and conditions into the existing typed contract without mutation or invented counters. One regression covers order, conditions and read-only behavior. Advanced routing screen synchronization and server-side apply remain incomplete; this change alone does not make that screen operational. Latest backend read change is not yet packaged.

RoutesScreen now refreshes installed Xray rules and outbounds over authenticated RPC through routingService. Live drafts remain in memory rather than prototype localStorage, and applyChanges explicitly refuses local-only success until server-side routing apply is implemented. Installed balancer mapping remains incomplete. TypeScript passed and 57 Python tests passed. Current routing integration changes are not yet in the Windows installer.

Routing rule apply now sends structured drafts to authenticated SSH/HTTP RPC. Backend validates identities, conditions and installed outbound targets, preserves unrelated Xray configuration, invokes official Xray configuration validation, restarts and checks the owned service, and restores previous config/state on post-validation failure. Invalid candidates do not restart the live service. Disabled drafts persist in managed routing state bound to actual routing config. New tests cover apply/preservation, rejected validation and restart rollback; 60 Python tests pass and TypeScript passes. Outbound editing, balancer editing, tunnel actions and extended client conditions remain incomplete. Current changes are not yet packaged or tested on Ubuntu. Official reference: https://xtls.github.io/en/config/routing.html

Routing domain aliases suffix:/exact: now translate to Xray regexp/full rules; network any translates to tcp,udp. A configuration generated by the actual backend apply path was validated using official Xray 26.3.27 Windows binary (Configuration OK); systemctl operations in that local check were stubbed, so this is core configuration evidence, not Ubuntu service proof. Saved validation configuration: artifacts/xray-validation/routing-config.json. Added alias regression; 61 Python tests pass.

Windows installer rebuilt including installed routing reads and checked rule apply; packaged Python and native main sources match current files. Advanced outbound/balancer/tunnel integration and Ubuntu deployment remain incomplete.

Live routing integration regression now runs the actual bundled routingService with a desktop RPC adapter: rejected server apply retains the existing active rules and unsaved draft; successful apply refreshes installed state; live initialization/editing never accesses prototype localStorage. All 9 Node tests pass. This is frontend contract behavior with a controlled RPC adapter, not a real SSH deployment or rendered Ubuntu panel proof.

Xray reinstall now retains the existing managed configuration when settings and xray.json are present, instead of regenerating initial listeners/routing/outbounds. Existing protocol/domain/port assignments are already checked before provisioning. Retained config is validated with Xray before service startup. A regression verifies edited routing/listeners remain byte-for-byte unchanged and validation occurs. Latest provisioner change is not yet packaged.

Windows installer rebuilt with Xray reinstall preservation. Packaged provision.py, control_plane.py and native main match current sources. TypeScript/build passed. Local suite evidence is 62 Python and 9 Node tests; real Ubuntu deployment and advanced integration remain incomplete.

Routing apply now also compiles enabled Xray outbound definitions, validates tags/protocols/endpoints, preserves imported authentication and transport settings, and saves outbound metadata tied to actual config. Rules can target the compiled installed outbounds. Missing authentication settings are rejected before mutation. Shared validation/restart/recovery covers outbound changes and restores metadata on failure. Live outbound views remove fake latency and use static configuration status. Three new regressions cover compilation, pre-mutation rejection and rollback; 65 Python tests pass. Generated SOCKS outbound config validated with official Xray 26.3.27 Windows binary (Configuration OK); no upstream connection or Ubuntu systemctl operation occurred. Official reference: https://xtls.github.io/en/config/outbounds/socks.html. Balancer/tunnel integration remains incomplete. Current changes are not yet packaged.

Windows installer rebuilt with checked Xray outbound editing/apply. Packaged Python and native main files match current sources. TypeScript and frontend build passed. Local suites passed 65 Python and 9 Node tests; actual upstream connectivity, Ubuntu deployment and remaining advanced scope are unverified/incomplete.

Balancer definitions now compile into real Xray routing config with random, roundRobin, leastPing and leastLoad strategies, selector-prefix validation and installed fallback checks. BALANCER rule actions resolve enabled balancer tags. Least-ping/load strategies configure background observation with 60-second HTTPS probes; actual results are not returned to the panel yet, so live member latency/load displays show unavailable rather than prototype values. Balancer drafts persist with routing config and share configuration validation/restart/recovery. Added 2 regressions; 67 Python and 9 Node tests pass; TypeScript passes. Generated configuration for all four strategies validated using official Xray 26.3.27 Windows binary. This does not prove live observation/failover on Ubuntu. References: https://xtls.github.io/en/config/routing.html and https://xtls.github.io/en/config/observatory.html. Current changes are not yet packaged.

Windows installer rebuilt with checked balancer configuration. Packaged Python and native main sources match current files. TypeScript/frontend build passed. Local evidence: 67 Python and 9 Node tests; live observation/failover, Ubuntu deployment and remaining advanced scope unverified/incomplete.

Actual Xray runtime loopback smoke passed: backend-generated routing configuration was loaded by official Windows Xray 26.3.27, real SOCKS5 client traffic reached the allowed local HTTP target once and never reached the blocked target. Evidence: artifacts/xray-validation/loopback-result.json; reproducible script: tests/xray-loopback-smoke.py. The Xray process and temporary HTTP servers were terminated/closed after the check. This proves local core routing/traffic behavior; Ubuntu systemctl operations were not executed and this does not verify remote deployment, TLS/client connectivity or failover.

Expanded actual loopback runtime smoke passed through two official Xray 26.3.27 Windows cores: backend-generated SOCKS outbound preserved credentials and forwarded HTTP traffic through a password-authenticated upstream, wrong credentials were rejected, and the blocked target received zero requests. Both cores and HTTP servers were cleaned up. Latest evidence: artifacts/xray-validation/loopback-result.json. All endpoints were loopback; Ubuntu deployment, public TLS connectivity, observation/failover and remaining panel scope remain unverified/incomplete.

Direct SSH protocol toggle now validates and changes only /etc/sorna/sshd_config ListenAddress between public IPv4 and loopback, restarts/checks only sorna-sshd, and restores configuration/state on post-validation failure. Dedicated backing listener remains usable for TLS; administrative SSH is not targeted. Reinstall retains direct SSH disabled state. Restarting the dedicated unit can disconnect existing VPN sessions, including TLS-backed sessions. Added 3 regressions for bind scope, candidate rejection and restart rollback. Latest changes are not yet packaged and real Ubuntu sshd behavior remains unverified.

Windows installer rebuilt with direct SSH protocol lifecycle control; packaged Python/native main files match current sources. TypeScript/frontend build passed. Latest local suite evidence: 70 Python and 9 Node tests plus actual official-core authenticated loopback traffic. Ubuntu deployment and remaining full-panel scope are incomplete.

Certificate automatic renewal now reads and atomically updates the installed domain's Certbot renewalparams autorenew policy, preserving nested webroot configuration and unrelated certificates/timers. Native RPC and existing panel toggle are connected; errors do not report success. A private backup is retained and audit failure restores the prior policy. Explicit manual renewal overrides a disabled policy for that certificate only. Four regressions passed: policy parsing, domain scope, rollback and scoped manual command. Latest local evidence: 74 Python and 9 Node tests; TypeScript passed. Actual Certbot renewal/ACME and Ubuntu deployment remain unverified because no test server is available. Official source: https://raw.githubusercontent.com/certbot/certbot/v1.21.0/certbot/certbot/_internal/storage.py .

Windows installer rebuilt with certificate renewal policy control. Packaged provision.py, control_plane.py and native main match current sources; TypeScript/frontend build passed. Ubuntu/ACME verification and remaining full-panel scope remain incomplete.

Certificate DNS validation is now a live RPC from the existing panel. The remote agent resolves A/AAAA addresses through the server system resolver in a bounded child process and compares every returned address against the saved installation host, ignoring client-supplied target claims. Resolution failures return failed; mixed or mismatched addresses return propagating; only a matching set returns verified. The panel clears its spinner on failure and does not show successful validation for failed/mismatched results. This is one resolver view, not evidence of global DNS propagation, external port-80 reachability or ACME challenge completion. NAT/proxy/domain installations whose public address differs from the saved host are conservatively unmatched. Three regressions added: address sets, invalid/failing lookup and saved-host authority. 77 Python tests and TypeScript pass. Actual certificate issuance/migration still requires implementation and real Ubuntu verification.

Windows installer rebuilt with live certificate DNS validation; packaged remote/native sources match current files. Existing AppProvider integration test now confirms the live DNS failed result passes through without simulated success; all 9 Node tests pass. 77 Python tests, TypeScript and frontend build pass. Actual Ubuntu DNS/ACME deployment and full panel scope remain incomplete.

Existing-domain certificate issuance is now a real native/web RPC from the original panel. The backend validates the installed server/domain, key type, email and automatic-renewal flag before mutation; requires matching server-resolved DNS and active validated nginx; invokes scoped Certbot webroot certonly with the requested RSA-2048/P-256/P-384 key and a 300-second process limit. Explicit issuance forces renewal of an existing lineage. It verifies actual certificate hostname/dates after Certbot, updates the domain-specific renewal policy with private backup, then validates/reloads/checks configured active TLS consumers. UI failure preserves the form and reports the error instead of adding a healthy mock certificate. Native RPC deadline is 420 seconds; generated nginx API proxy timeout matches it, and the challenge path uses the Certbot webroot. Added 4 backend regressions and an AppProvider integration assertion for failed issuance; 81 Python and 9 Node tests pass; TypeScript passes. New domains/listener migration, independent key inspection, real ACME reachability and actual Ubuntu deployment remain incomplete. Issuance is not a rollback transaction: ACME issuance can succeed before a later policy or service check fails. Changes to generated nginx settings require installation/update before they affect an existing server. Sources: https://manpages.ubuntu.com/manpages/jammy/man1/certbot.1.html and https://eff-certbot.readthedocs.io/en/stable/using.html .

Compatibility check: Ubuntu 22.04 packages Certbot 1.21.0; its official versioned CLI reference confirms the webroot, cert-name, force-renewal, rsa-key-size, key-type and elliptic-curve flags used here: https://raw.githubusercontent.com/certbot/certbot/v1.21.0/certbot/docs/cli-help.txt . The Jammy manpage itself contains only package metadata.

Windows installer rebuilt with existing-domain certificate issuance; packaged remote/native sources match current files. TypeScript/frontend build passed. Final local suite: 81 Python and 9 Node tests. Actual Ubuntu ACME issuance, new-domain migration and remaining panel features are incomplete.

Certificate partial-completion reporting hardened: once Certbot returns successfully, later certificate/policy/service/audit failures report that Certbot completed but installation verification failed. AppProvider refreshes actual certificate inventory after a failed issuance, preserving the original error even if refresh/reconnection also fails. This reconciles potentially issued certificates without claiming the operation succeeded. Backend partial-completion regression and live AppProvider refresh assertion passed: 82 Python tests, 9 Node tests and TypeScript. Real Ubuntu/ACME and remaining scope remain incomplete.

The AppProvider regression also checks that a failed inventory refresh does not replace the original ACME failure. Node suite remains 9 passing tests.

Windows installer rebuilt with partial certificate completion reporting and inventory reconciliation. Packaged remote/native sources match current files. TypeScript/build and 82 Python/9 Node tests passed; actual Ubuntu/ACME deployment and remaining full-panel scope remain incomplete.

Certificate public-key inspection now uses OpenSSL x509 on the actual certificate, separating public-key algorithm/size/curve from the issuer's signature algorithm. Unknown/unreadable keys remain unavailable in the catalog; the original panel no longer substitutes ECC-P256 or an assumed signature for missing metadata. Post-issuance verification requires the actual key to match the selected RSA-2048/P-256/P-384 option before policy updates or service reloads. OpenSSL is an explicit Ubuntu dependency. Three added tests cover signature-vs-key distinction, key mismatch, and actual local self-signed certificates generated with the installed Windows Git OpenSSL executable for all three key types; all 85 Python tests pass with no skips. Ubuntu/ACME issuance remains unverified. Official reference: https://docs.openssl.org/3.0/man1/openssl-x509/ .

Windows installer rebuilt with actual certificate public-key metadata and requested-key verification. Packaged remote/native sources match current files; TypeScript/frontend build and 85 Python/9 Node tests passed. Actual Ubuntu/ACME and remaining full-panel scope remain incomplete.

Panel log clearing is now a native/web live RPC. It clears only /etc/sorna/logs.json, retains a new authenticated-administrator clear event, and restores previous events if recording the clear fails. It does not clear systemd journals or protocol-service logs. UI state changes only after a successful response and shows errors on failure; layout is unchanged. Two backend regressions pass, with 87 Python tests and TypeScript passing. Real Ubuntu verification and remaining full-panel scope are incomplete.

Windows installer rebuilt with persistent panel log clearing. Packaged remote/native files match current source; TypeScript/frontend build and 87 Python/9 Node tests passed. Ubuntu deployment and remaining full-panel scope are incomplete.

Live log inventory now merges panel audit records with the latest 200 journal entries from the last 24 hours for installed managed services, nginx and the agent. Read-only journalctl uses a fixed unit allowlist and limited output fields; administrative ssh.service is excluded. Priority/timestamps/cursors map to panel log severity/time/stable identifiers; non-text or unrelated records are excluded, messages are bounded to 4096 characters. Journal failure produces an explicit unavailable warning while retaining audit records. Clearing panel audit records never deletes journal history, so service entries reappear on refresh. Two regression tests for mapping/scope and failure reporting pass; 89 Python tests passed. Real Ubuntu journal access remains unverified. Official source: https://www.freedesktop.org/software/systemd/man/255/journalctl.html .

Windows installer rebuilt with live service-journal inventory. Packaged remote/native sources match current files; TypeScript/frontend build passed. Latest Python suite: 89 passed. Node application sources did not change in this step; prior 9 passing Node tests remain the latest Node evidence. Actual Ubuntu journal/deployment and remaining full-panel scope remain incomplete.

Log-clearing response now immediately includes retained service journal entries, matching subsequent log refreshes rather than temporarily hiding them. Success text explicitly identifies audit events as cleared and service history as retained. Added regression for clear/read consistency and removal of old audit events. Actual Ubuntu and remaining panel scope remain incomplete.

Windows installer rebuilt with consistent clear/read log inventory. Packaged remote/native files match current sources; TypeScript/frontend build and 90 Python tests passed. Real Ubuntu deployment and remaining scope are incomplete.

Actual DNS probe results now persist for five minutes and are bound to the saved DNS configuration fingerprint. Healthy units plus a current successful resolver query yield active status with measured elapsed lookup time; failure yields degraded without stale latency, changed configuration or elapsed validity returns untested. The measurement includes local resolver/cache/process time and is not proof of encrypted upstream transport. Existing live context refreshes settings after the test, and the settings screen reports transport failures without leaving an unhandled error. Two backend regressions and the actual AppProvider live failure/refresh assertion pass: 92 Python tests, 9 Node tests and TypeScript. Actual Ubuntu resolver verification remains pending.

Windows installer rebuilt with actual DNS test status persistence and configuration/age invalidation. Packaged remote/native files match current sources. TypeScript/frontend build and 92 Python/9 Node tests passed. Real Ubuntu and remaining full-panel scope remain incomplete.

Server RX/TX rates now derive from /proc/net/dev byte deltas on distinct default-route interfaces, excluding loopback and the managed WireGuard interface. Private samples bind counters to the current boot and interface set; first sample, reboot, counter reset, malformed/unavailable files, sub-100ms or over-five-minute intervals return unavailable rather than invented traffic. The existing map displays unavailable as a dash and preserves genuine zero values instead of substituting prototype 18.4/64.2 Mbps values. This measures uplink interface averages between inventory reads, not per-user VPN traffic or quota accounting; policy-routing/complex multi-uplink semantics remain limited. Added fixture regression covers measured RX/TX, loopback exclusion, zero traffic and reboot reset. Real Ubuntu runtime remains unverified. Official source: https://docs.kernel.org/filesystems/proc.html .

Windows installer rebuilt with uplink byte-delta telemetry and unavailable/zero map display. Packaged remote/native files match current sources; TypeScript/frontend build and 93 Python tests passed. Actual Ubuntu metrics and remaining full-panel scope are incomplete.

The live AppProvider now refreshes server inventory every 30 seconds while visible, using read-only getServers. Scheduling happens after each completed request, avoiding overlapping polls. Hidden panels skip reads; effect cleanup prevents late responses or retries from updating a closed/replaced view. Failed polls mark cached server data degraded and network metrics unavailable, preserving last-seen evidence; the next successful read restores actual state. Preview mode does not poll. Two fake-clock tests exercise visibility, recovery, no overlap and late-response cleanup: all 11 Node tests and TypeScript pass. Python sources did not change; prior 93 passing Python tests remain the latest backend evidence. Actual Ubuntu polling remains unverified.

Windows installer rebuilt with visible-panel server polling. Packaged remote/native files, index.html and generated JS/CSS assets match current build byte-for-byte; nested archive paths require Windows normalization for extraction. Original CSS source matches ui-source-baseline.json. TypeScript/frontend build and 11 Node tests passed; latest backend suite remains 93 passing tests. Actual Ubuntu polling and remaining full-panel scope remain incomplete.

CPU usage now uses /proc/stat counter deltas rather than load-average divided by core count. It excludes idle/iowait and avoids summing guest fields again; guest time is already represented in the user/nice counters. Samples require the same boot/core count and valid elapsed interval; resets, unavailable counters and first reads produce unavailable status. The map shows unavailable rather than an invented percentage, including after polling errors. The interval average includes steal time among non-idle fields and is not a process-by-process profile. Regression checks 50% measured busy time, zero during idle/iowait, no extra guest contribution and CPU-count invalidation. Real Ubuntu measurement remains unverified. Reference: https://docs.kernel.org/filesystems/proc.html .

Windows installer rebuilt with CPU counter-delta telemetry and unavailable handling. Packaged remote/native and generated frontend files match current sources/build; TypeScript/frontend build and 94 Python/11 Node tests passed. Actual Ubuntu measurements/deployment and remaining full-panel scope remain incomplete.

WireGuard interface form can now apply MTU changes to the installed sorna0 interface. Backend validates integer 1280..9000 and installed protocol, persists only the MTU line with private atomic writes, and applies ip link MTU without restarting the interface. Active interface MTU is read before modification so recovery restores actual prior runtime value as well as the original configuration; disabled interfaces are updated on disk without being started. Recovery failures are explicit. Frontend rejects changes to other interface fields before sending the MTU RPC and reloads actual config after success. Full port/address/key/DNS/hook migrations remain incomplete. Two regressions cover disabled persistence and failure restoration. 96 Python tests and TypeScript passed; actual Ubuntu/WireGuard runtime remains unverified. Official reference: https://github.com/WireGuard/wireguard-tools/blob/master/src/wg-quick/linux.bash .

Windows installer rebuilt with live WireGuard MTU editing. Packaged remote/native/frontend files match current sources/build; TypeScript/frontend build and 96 Python/11 Node tests passed. Full interface migrations, actual Ubuntu/WireGuard verification and remaining panel scope are incomplete.

Corrected a fresh-install compatibility defect in MTU editing: the provisioner intentionally omits MTU to let wg-quick select it automatically, while the new editor initially required an existing MTU line. The setter now inserts a scoped interface MTU line when absent, preserving peer and hook text, and still rejects duplicate MTU/ambiguous interface sections. Reinstallation preserves an explicit configured MTU instead of discarding it. Two added regressions exercise initial auto-MTU config and generated reinstallation config. Port migration remains incomplete; actual Ubuntu/WireGuard runtime remains unverified.

Windows installer rebuilt with fresh-install MTU editing and reinstallation preservation fixes. Packaged remote/native/frontend files match current sources/build; TypeScript/frontend build and 98 Python tests passed. Actual Ubuntu/WireGuard verification, port migration and remaining panel scope remain incomplete.

WireGuard port migration is now a live native/web RPC. It rejects installed-listener and occupied UDP-port conflicts, requires matching stored/config/runtime ports, and modifies only the program-owned sorna UDP accept rule and managed firewall script. Active interfaces move via wg set and read back the new listen port; disabled interfaces remain stopped. Stored ports and config update together so newly generated client profiles use the new endpoint port. Rollback restores files/registry/runtime and previously owned rules, with explicit incomplete-recovery errors. Generic pre-existing UFW rules are retained because ownership is not recorded; cloud firewall changes remain external. Existing client profiles must be refreshed after a port change and active connections may be interrupted. Frontend supports port or MTU changes separately; address/DNS/endpoint/hooks still require unfinished migrations. Reinstallation requires a draft matching the current migrated port. Added regressions for owned scope, disabled persistence, collision rejection and rollback. Actual Ubuntu runtime remains unverified.

Validation of WireGuard port migration: 101 Python tests and 11 Node tests passed, along with TypeScript and frontend build checks. The Windows package was rebuilt; embedded source and frontend files match the current workspace. Active-interface commands were tested with controlled fixtures, not an Ubuntu kernel. Official references: https://www.wireguard.com/quickstart/ and https://github.com/WireGuard/wireguard-tools/blob/master/src/man/wg.8 .

WireGuard port recovery now marks firewall changes before executing commands and reconciles the actual owned rule state after failure. This handles command timeouts after successful kernel mutation without deleting a previously existing destination rule. Runtime port restoration is read back and verified. Stateful timeout fixtures cover both rule insertion and deletion; all 102 Python and 11 Node tests pass. This does not provide crash recovery after termination of the control-plane process; actual Ubuntu validation remains pending.

WireGuard inventory now reports an explicit error if an active interface MTU cannot be read from sysfs, instead of substituting its configured or automatic value. The existing inventory test now supplies an actual sysfs-shaped fixture with MTU 1380, verifies both interface and listener output, then removes the MTU file and verifies the read error. All 102 Python tests pass. Inactive interfaces continue to report configured MTU or zero when automatic; no Ubuntu kernel was available for validation.

The live WireGuard interface service now accepts a partial port-only or MTU-only update. Omitted MTU is no longer treated as a simultaneous change, and empty or unchanged saves perform only a server readback without a mutation RPC. Unsupported address/hook changes and simultaneous port/MTU migrations remain rejected before mutation. A bundled frontend service test validates both partial mutations, no-op saves, rejection boundaries and preservation of the last successful configuration after RPC failure. All 12 Node tests pass; existing 102 Python tests passed in the preceding backend validation. No visual layout was changed.

WireGuard endpoint integration: the existing interface form can now save a port-free DNS hostname or unbracketed IP as a dedicated wireguardEndpoint setting. Management, Xray and SSH addresses remain separate. Input rejects malformed hosts, loopback/unspecified/multicast IPs and embedded ports or configuration injection; hostname syntax validation does not prove DNS resolution or network reachability. Endpoint, port and MTU changes are applied separately. Installer reapplication preserves the endpoint override. getClients and getWireguardConfig regenerate WireGuard profiles from current endpoint, port and DNS while retaining client identities and keys. This corrects stale stored profiles after a port migration. Already downloaded profiles are not changed automatically. The Xray URI subscription route remains Xray-only. Tests cover rejected endpoint values, audit-failure rollback, IPv6 profile formatting, DNS inclusion, identity preservation, reinstall preservation and frontend endpoint RPC dispatch; 105 Python and 12 Node tests pass. Official endpoint reference: https://www.wireguard.com/quickstart/ . Actual Ubuntu and external DNS/network tests remain pending.

WireGuard profile reads now derive the server public key once per requested client batch, rather than launching wg pubkey for every client. This reuse is confined to the request and reads the current private-key file on the next request. A 20-client fixture verifies distinct client keys/profiles, a subsequent server-key change and no command for an Xray-only batch. All 106 Python tests pass. No network throughput or Ubuntu deployment claim follows from this fixture.

Multi-location and tunnel follow-up: their existing forms share the native SSH test. This now runs a read-only privileged preflight that rejects unsupported OS/version/architecture, absent systemd or missing root/passwordless-sudo access before reporting connected. A fixture covers supported Ubuntu 24.04, unprivileged access, unsupported architecture and Debian. Both standard/reverse controls already exist, but multi-node installation remains rejected and tunnel deployment is not implemented yet. Native syntax verification passed. Separately, the WireGuard DNS override now feeds client profiles independently of system DNS, validates IP-only resolver lists, supports clearing and is retained by reinstall; frontend/backend checks pass. These latest changes have not yet been included in a rebuilt installer.

Cluster preflight foundation: desktop/cluster-preflight.cjs validates enabled main/location/entry targets, both tunnel-type names, selected enabled exit, unique node identifiers and distinct hostnames/IP strings. It connects through the existing host-key verified SSH transport and executes the read-only Ubuntu preflight on every target; any failure closes all opened connections before provisioning. The native installation runner now uses this path. Two tests cover all-node checking, failure cleanup and both-mode topology rejection. Multi-location/tunnel validation remains blocked until deployment is implemented; this helper does not by itself enable either feature. Official GOST port-forwarding documentation confirms local/remote TCP and UDP forwarding, forwarding chains and remote BIND requirements: https://gost.run/en/tutorials/port-forwarding/ . Latest source changes are not yet packaged.

Tunnel configuration generation: remote/tunnel_config.py builds paired GOST v3 entry/exit configurations for standard local forwarding (entry initiates) and reverse remote forwarding (exit initiates). Each selected protocol port is mapped to the exit loopback service, with UDP/rUDP for WireGuard and TCP/rTCP for the other installed protocols. TLS uses a dedicated certificate, key, private CA, serverName and secure verification; reverse relay enables BIND. UDP buffer size is 65535 and idle lifetime 60s. Two configuration tests verify direction, protocol mapping, certificate verification fields and invalid input. This is generation code only: a pinned GOST binary, dedicated certificate issuance, actual GOST acceptance/traffic tests, Ubuntu service deployment, firewall scope and installer orchestration are still required. Original UI descriptions of reverse direction must be reconciled before enabling deployment. Sources: https://gost.run/en/tutorials/port-forwarding/ and https://gost.run/en/tutorials/tls/ .

Tunnel PKI foundation: remote/tunnel_pki.py generates a private ECDSA P-256 CA and distinct 90-day server/client leaves with constrained TLS purposes and sorna-relay SAN. OpenSSL verifies both leaves before material is returned. The CA signing key is never returned, and temporary files use a private directory/umask and are removed after generation. A real local OpenSSL test verifies both valid purposes, wrong-host rejection and rejection of swapped client/server certificate roles. This is not a TLS traffic test or an installed Ubuntu service. Certificate distribution, role assignment to entry/exit, service integration and coordinated renewal remain pending. The latest installer has not been rebuilt with these modules.

Pinned tunnel binary: the official GitHub release API currently reports GOST v3.3.0. remote/tunnel_binary.py pins linux amd64 SHA256 676fb7f78d267b6ae73df719c0c7f2b565dde7147da935cfafbc1e1da558b6d5 and arm64 SHA256 d03699e3f385d4ff5dad68046712adfcc7515325a064d2ab046e0bece30f8f8f. Downloads are size-bounded, verified before extraction, and only one regular gost member is read; the destination is replaced atomically. A fixture verifies checksum rejection and symlink rejection. The official Windows amd64 archive was downloaded and verified against SHA256 cc8ac946f86994a3aed47ef1f838cfb6b7649d9245c91fcb9899654b33d61170 for forthcoming local traffic tests. Source: https://github.com/go-gost/gost/releases/tag/v3.3.0 . Deployment orchestration remains pending.

Real GOST traffic validation: tests/tunnel-loopback-smoke.py starts the verified official Windows GOST 3.3.0 binary twice per mode using generated mutual-TLS credentials and real TCP/UDP echo sockets. Standard and reverse configurations both carried TCP and UDP payloads and returned exact replies. The first reverse run exposed GOST's empty-host bind handling (0.0.0.0::port); configurations now explicitly use 0.0.0.0:port. Both modes subsequently passed. Test subprocesses, echo sockets, logs and temporary private keys are closed/removed after execution. This proves local Windows loopback transport only; Ubuntu deployment, external routing/firewalls, reconnect behavior and real VPN sessions remain unverified. Installer orchestration is still incomplete and latest source is not yet packaged.

Ubuntu tunnel deployment staging: remote/tunnel_deploy.py validates the selected mode/side, verifies certificate chain, purpose, SAN, remaining lifetime and matching private key, then writes a private immutable generation and installs the pinned GOST binary. Activation atomically switches a current symlink, writes the managed systemd unit, restarts/checks service health, then enables startup. Failure restores the prior pointer/unit and prior running/enabled intent; recovery failures are explicit. A real OpenSSL staging test passed; initial activation failure is tested with mocked systemctl and symlink switching because Windows requires extra symlink privilege. Linux systemd/symlink behavior is not verified. Distributed two-node activation, firewall rules, renewal and installer wiring remain incomplete. Latest modules are not packaged.

Two-node orchestration: desktop/tunnel-orchestrator.cjs uploads the allowlisted Python modules over prepared SSH connections, generates private tunnel credentials on the exit server without logging key material, stages both sides, then activates relay-server first and forwarding-client second. Every activation attempt is recorded before RPC so uncertain disconnects trigger restore attempts. A second-side failure restores both attempted sides; incomplete distributed recovery names affected node IDs. Remote deployment now retains a private activation snapshot and exposes restore. Both standard/reverse ordering and failure cleanup pass controlled transport tests. Native run contains the deployment hook and redacts credentials for all selected nodes; hidden SSH-TLS backing ports are excluded from public relay forwarding. Existing installer validation continues to reject tunnel/multi-location until missing firewall/preflight/provisioning integration is completed. No real two-server activation was performed and newest source is not packaged.

Tunnel firewall integration: each server-side relay allow rule is constrained to resolved IP addresses of the peer, with iptables or ip6tables by source family. IPv4 entry forwarding ports receive protocol-specific TCP/UDP rules. The managed unit re-applies current rules before start; no global policy flush or administrative SSH change is performed. Only newly added or previously registered sorna-tunnel rules become owned; pre-existing identical unregistered rules remain unowned and are preserved. Migration removes only owned obsolete rules, verifies changes and restores actual prior presence after errors including a post-mutation timeout. Activation snapshots now retain previous owned firewall policy for local/distributed restore. Tests cover unowned-rule preservation, mutation-timeout recovery and IPv6 source-family validation. Entry forwarding currently listens on IPv4 only. Source-address DNS changes, real Ubuntu rules and cloud firewall reachability remain unverified; multi-node installation validation is still gated.

Two-node post-activation health: deployment now checks the managed service, required TCP/UDP listeners (waiting up to ten seconds) and a verified mutual-TLS 1.2 handshake from forwarding client to relay host using the private CA and sorna-relay identity. Server-side checks report no peer TLS verification claim; client-side succeeds only after its probe. The orchestrator checks both nodes before reporting completion and restores both on health failure. Fixtures cover a healthy listener inventory, an active service with missing ports, and both-side rollback after a health rejection. This handshake check does not prove an end-to-end VPN session or UDP performance; actual SSH/Ubuntu runs remain unavailable. Installer gating, multi-location provisioning and latest Windows packaging remain pending.

Multi-location provisioning path: desktop/node-provisioning.cjs now sends the real provisioner, control plane, web assets and selected protocols to main and every prepared additional location, with per-node port allocation and progress identifiers. Tunnel entry is excluded from full VPN provisioning. Main is provisioned first; when TLS is selected its domain certificate/key are read over authenticated SSH into memory and sent to additional locations. The Ubuntu provisioner validates chain trust, hostname, expiry and key match before installation and records main certificate ownership. This avoids attempting HTTP-01 issuance against a domain resolving to the main server on every additional node. Fixtures cover per-node SSH collisions, source transfer, certificate propagation and rejection before certificate writes. This remains incomplete: automatic certificate redistribution on renewal, cluster inventory/client management and full feature validation are not yet enabled. No actual Ubuntu node was provisioned and current Windows artifact is stale.

Cluster inventory integration: location IDs, role, location/country code and management SSH port are now persisted in each node's settings and returned by its real getServers response. The Windows native path retains successfully installed node targets in memory and queries every node independently using verified SSH, returning distinct IDs. Promise-all-settled preserves successful nodes when another fails; failures become offline rows with unavailable CPU/network flags and no invented lastSeen value. A collector test covers partial failure, real zero metrics and independent IDs. This is Windows-session inventory only: reconnect discovery, shared web-panel inventory, cluster client management and node-specific actions remain incomplete. Multi-location/tunnel validation remains gated, so these source paths are not yet an enabled installer feature. Latest source is not packaged.
# Durable cluster client creation (implementation, final validation pending)

Windows now writes a credential-free creation journal before changing any node. Ubuntu records the generated account in root-private creation intents before creating SSH users or applying protocol configuration. Recovery discards only accounts owned by that creation operation; a newer account edit blocks destructive cleanup. Successful creation switches the journal to committing before removing intents, so cleanup failures retain the created accounts and can be retried after reconnecting. Unresolved creation intents are retained until explicit recovery rather than silently expiring and leaving orphan SSH accounts.

Final tests, installer rebuilding and live Ubuntu verification remain pending. This entry is not a completion claim for the broader panel feature gaps.

# Installer multi-location and tunnel input activation (validation pending)

The installer schema now preserves tunnel settings and parses enabled locations using the real SSH target contract. It rejects duplicate or reserved node IDs, repeated hosts, missing enabled locations, invalid tunnel modes/exits and panel/management-port collisions on every provisioned location. Disabled drafts do not require unused SSH credentials. This removes the previous unconditional multi-location/tunnel rejection and connects existing forms to the existing preflight, provisioning and tunnel deployment paths without layout changes. Final validation and a rebuilt Windows installer remain pending.

# Tunnel client ingress and node identity correction (validation pending)

After deploying and checking either tunnel mode, Windows records the entry host on the selected exit control plane. Generated and existing client profiles now use that host for Xray links, WireGuard endpoints and SSH connection addresses; current installed protocol ports are used when returning profiles. Node-local subscription responses regenerate profiles using that saved ingress rather than returning stale exit-address links. Cluster merging preserves the returned ingress address. Subscription HTTP itself remains on the node's panel address because the tunnel only forwards selected VPN protocol ports.

The `getNodeIdentity` RPC had been accidentally placed inside WireGuard account creation and referenced an undefined variable. It now resides in the RPC dispatcher, restoring the identity path required before cluster mutations. Final debugging, Ubuntu runtime validation and installer packaging remain pending.

# Live shared subscription implementation (partial coverage, validation pending)

HTTPS multi-location accounts assigned to main now get a shared subscription URL hosted on main. Root-private source capabilities remain separate from account revisions. Each request connects directly to the configured node host while checking the panel certificate against its domain, so secondary nodes sharing the main certificate/domain do not accidentally fetch main's account. Requests have bounded response sizes/timeouts, accept only VLESS/Trojan subscription links, reject redirects/non-success responses and return 503 on node failures instead of stale partial links. Remote 404 omits disabled/deleted accounts. Network requests run outside the control-plane state lock. Nginx forwards the shared subscription route, and merged inventory prefers the stored shared URL.

Automatic recovery of failed shared-subscription setup, accounts not assigned to main, non-HTTPS panels and common WireGuard/SSH download delivery still need implementation. Existing installations require the updated provisioner/configuration. Final tests and packaging are pending. HTTP/TLS implementation reference: https://docs.python.org/3/library/urllib.request.html (primary Python documentation; transport uses standard-library socket/ssl/http.client).

# Persistent shared-subscription setup recovery (validation pending)

Creation journals now retain a publishing phase after all node accounts are committed. Subscription setup reads current node-local capabilities through verified SSH and stores only node IDs/endpoints in the Windows journal. An interrupted or failed publication resumes on reconnect; it never rolls back already committed accounts. Recovery validates that every created account still exists before publishing and reuses the server's existing shared token. Completed creation-intent cleanup permits subsequent account edits, while discard continues to reject newer edits. Journal validation forbids publishing phases for update/deletion operations and requires their prior revisions.

Non-HTTPS sources and accounts without main assignment are still not covered by this publication helper. Final tests and packaging remain pending.

# Shared subscription for accounts outside main (validation pending)

Creation now verifies main as a subscription coordinator even when account assignments contain only secondary locations. The coordinator role is recorded without credentials in the creation journal and excluded from account creation, discard and creation-intent commit. Reconnect recovery retains that distinction. Sources include only nodes where accounts were created. Main exposes stored shared URL inventory through authenticated RPC so merged client inventory can retrieve the common URL without inventing a main account. Coordinator journals require at least one actual account node and only permit main as coordinator. The shared endpoint requires HTTPS on its coordinator as well as sources.

Non-HTTPS installations, shared WireGuard/SSH downloads and final verification remain pending.

# Shared WireGuard and SSH profile delivery (validation pending)

Node capability endpoints now return an allowlisted profile object with account/node identity, actual ingress host, Xray links and, when installed, WireGuard configuration and SSH connection credentials. Shared profile endpoints gather those objects live through the existing verified HTTPS transport, check the returned account ID and reject unavailable locations instead of returning cached credentials. They use the existing subscription capability, return no-store JSON and expose a separate profileBundleUrl in typed client inventory. Nginx routes both endpoints. These are user connection credentials; panel credentials, server private keys and administrative SSH credentials are excluded.

Existing UI download actions still require integration with profileBundleUrl; final tests and packaging remain pending. Non-HTTPS cluster transport remains outstanding.

# Existing profile export button connected to live account profiles (validation pending)

The existing Export All Profiles action now calls authenticated control-plane RPC in live mode. Windows transports this request over verified SSH; browser deployments use their same-origin authenticated RPC. The main coordinator gathers current per-node profiles for shared accounts, while standalone accounts use current local profiles. A shared allowlist generates both capability responses and authenticated exports, including actual node host, Xray links, WireGuard config and SSH connection details. Download failures retain the modal and expose retry text in the existing button; layout is unchanged. The previous removal of an unattached download anchor was corrected.

Final debugging and package rebuilding remain pending. Non-HTTPS cluster delivery remains an outstanding requirement.

# WireGuard server key rotation (validation pending)

The existing server-key button now calls a real root control-plane operation over the normal authenticated transport. The server checks installed key consistency, generates an actual WireGuard keypair, updates root-private key/config files, changes the running interface key and verifies its public-key readback. On synchronous failure it restores prior files and runtime key, reporting incomplete rollback explicitly. Disabled interfaces receive the persisted key for their next start. Current client-profile generation derives the new server public key, so users must refresh profiles after rotation. Crash-safe key-rotation recovery remains to be added.

A Windows text-encoding error truncated WireguardSetupView.tsx during editing. The file was recovered from the original project ZIP and its live inventory loading, interface RPC application and unsupported-operation guards were reconstructed before connecting key rotation. Layout source is retained, but this recovery makes full UI/source regression verification especially necessary. No final verification has run for these changes.

# WireGuard rotation interruption recovery (validation pending)

Key rotation now persists a root-private prepared/committed recovery record before file/runtime mutation. A prepared record restores the old key/config; a committed record completes the new state. Recovery validates that files still belong to the recorded transition, verifies a running interface's public key and refuses to overwrite newer configurations. It runs before RPC operations, at control-plane startup and before expiry processing. File writes and state records are flushed to disk, with directory synchronization on Ubuntu. A committed cleanup failure reports pending cleanup without rolling back the committed key.

WireGuard may start before the control plane during boot; a dedicated ordered recovery unit remains necessary to eliminate that startup interval. Runtime/systemd verification and final tests remain pending.

# Ordered Ubuntu boot recovery for WireGuard rotation (validation pending)

The provisioner installs a dedicated oneshot recovery service before WireGuard and the control plane. Their scoped systemd drop-ins require successful recovery before startup; the recovery unit remains active for subsequent service restarts. An interrupted key change is therefore resolved before WireGuard starts after reboot. Reinstallation also checks for an unfinished rotation and runs recovery before replacing protocol configuration. Recovery errors stop dependent service startup rather than exposing inconsistent key state.

Actual Ubuntu/systemd boot-order verification and final local tests remain pending; no production-readiness claim is made.

# Real WireGuard peer enable/disable (validation pending)

The existing peer toggle now sends the peer account ID, requested enabled state and current account revision to the control plane. Concurrent account edits are rejected. Enabling inactive or expired accounts is rejected. A peer-specific wgEnabled flag controls the actual WireGuard peer configuration without changing the account's Xray or SSH status. Configuration/state failures trigger restoration and explicitly report incomplete recovery. Peer inventory includes the revision and effective enabled state, and the screen reloads server inventory after successful mutation.

This operation still uses the common protocol apply routine, which unnecessarily restarts Xray; a WireGuard-only apply path and persistent interruption recovery remain to be implemented. Final verification remains pending.

# Scoped WireGuard peer application and durable recovery (validation pending)

WireGuard configuration application is now a separate helper. Peer enable/disable uses that helper and no longer restarts Xray. Configuration writes are atomic and flushed, and syncconf applies changes to the existing interface. A root-private prepared/committed journal stores the affected account transition. Recovery restores or completes the recorded account/configuration, refuses newer account revisions and supports boot before the interface exists. It runs through the ordered recovery service, before RPC/expiry processing and before local profile downloads. Reinstallation also detects pending peer operations before replacing protocol configuration.

Final local testing and actual Ubuntu runtime/systemd verification remain pending.

# WireGuard peer creation through the existing form (validation pending)

The existing add-peer form now creates a real WireGuard-only account through authenticated createClient and reloads installed peer inventory before opening its profile. The server generates actual private/public keys and optional preshared keys. Requested peer /32 addresses are checked against the managed subnet, reserved addresses and existing assignments; keepalive and client MTU are bounded. Generated profiles and inventory retain these settings, and omission of a preshared key is reflected in both server/client configurations. Desktop creation uses the existing persistent account-creation journal; browser creation still needs equivalent interruption recovery. Layout is unchanged.

Final tests, browser recovery, subnet migration and package rebuilding remain pending.

# Real WireGuard peer removal with account preservation (validation pending)

The existing peer-delete action now performs a guarded server mutation using the current account revision. It removes WireGuard credentials, protocol membership and the installed peer while retaining other account protocols and credentials. WireGuard-only accounts remain in the account inventory as disabled records; full account deletion remains an explicit Clients operation. The same root-private prepared/committed transition journal covers synchronous rollback, process interruption and reboot recovery. The screen reloads actual inventory and reports failure instead of removing a local mock peer.

Final verification remains pending. General peer editing, subnet/hook migration and WireGuard session termination still require implementation.

# Effective WireGuard disconnect and peer readback (validation pending)

Disconnect now resolves the displayed session to its actual peer and invokes guarded peer disable instead of deleting a mock session row. This blocks reconnection until the user explicitly enables the peer again, which is explained in the existing toast. The persistent peer transition journal covers interruption/reboot recovery. WireGuard application now compares the running peer public-key set with the requested enabled account set after syncconf and raises on mismatch. Unmeasured live session latency is displayed as unavailable instead of 0 ms.

Protocol semantics were checked against the upstream wg manual: https://git.zx2c4.com/wireguard-tools/about/src/man/wg.8 . Final local and Ubuntu runtime verification remain pending.

# Existing WireGuard listener switch connected to Ubuntu (validation pending)

The listener switch now invokes real service enable/start or disable/stop through authenticated RPC and reloads inventory. It sends the requested enabled state rather than an ambiguous toggle, preventing retries from reversing the intended action. Only the installed WireGuard listener is accepted. The backend retains configuration/service rollback and reports incomplete restoration.

Persistent service-state interruption recovery and final runtime/testing verification remain pending.

# Durable WireGuard service-state recovery (validation pending)

WireGuard service changes now record prior persisted settings, actual runtime/enablement state and requested state before mutation. The new settings are saved before starting the service so its startup condition sees the intended state. Prepared records restore the prior transition; committed records complete the desired state. Runtime readback verifies active/inactive status. Boot recovery restores persisted enablement without starting a dependent unit from inside its own prerequisite service. The WireGuard drop-in checks the recovered protocol state before starting, preventing a disabled interface from starting due to an already queued boot job. RPC/startup/expiry recovery and reinstallation include the service journal.

Actual Ubuntu/systemd behavior and final local tests remain unverified.

# Guarded WireGuard peer editing API (validation pending)

Authenticated peer editing now supports name, managed /32 address, client keepalive/MTU, keypair rotation and optional preshared-key changes. Addresses are validated against the existing managed subnet and other accounts; private keys are generated on Ubuntu. The peer transition journal covers rollback/interruption recovery and changes preserve other protocols. The typed frontend service exposes this operation. WireGuard application verifies both the running public-key set and peer AllowedIPs after synchronization.

The existing panel has no dedicated peer-edit form; wiring applicable existing account controls to this API remains outstanding. Subnet migration and final tests remain pending.

# WireGuard edits within guarded cluster account changes (validation pending)

The account-edit contract now accepts WireGuard address changes and a server-generated rotation request alongside name/status/notes. Each node validates its own address availability and generates its own new keypair. Generated credential fields are included in root-private change recovery records, while Windows still stores no account secrets. Cluster rollback checks actual prior key fields rather than the virtual rotation request. This allows the existing account form to submit one guarded cluster transition; frontend form normalization/wiring is still pending.

Final testing and package rebuilding remain pending.

# Existing account edit form wired to guarded WireGuard updates (validation pending)

Live account editing now submits supported name/status/notes and changed WireGuard addresses as one cluster mutation. Regenerate Keys records a rotation request until Save; each node generates its real keypair during the guarded update instead of receiving unrelated random preview keys. Unchanged preview-only form fields are not sent to the server. Unsupported changed fields are explicitly rejected before mutation, keeping the form open. Zero quota/device values remain valid in the inputs and opening an unlimited account no longer silently changes its device limit to two. Installed profiles identify their actual WireGuard listener tag.

Expiration, protocol membership, Xray/SSH credential changes and quota/device enforcement remain outstanding. Final source/UI regression checks and package rebuilding have not run.

# Account expiration edits across installed locations (validation pending)

The existing account form now submits changed expiration dates or removes expiration when unlimited is selected. Each node validates a future UTC timestamp and applies it in the same guarded cluster account transition, including persistent rollback. Re-enabling an expired account checks its newly requested expiry, allowing renewal plus explicit activation together. Unchanged dates preserve their original exact timestamp; unchanged EXPIRED status is omitted from the mutation instead of being rejected. Renewing the date alone preserves the account's disabled/expired status until explicitly activated.

Final tests, quota/device enforcement and remaining account migrations are still pending.

# Trojan credential rotation from the existing account form (validation pending)

The existing Trojan password field now submits changed credentials as part of the guarded cluster account update. Nodes require actual Trojan membership and validate credential length/control characters. Runtime Xray configuration is regenerated with the new credential; prior per-node credentials remain in root-private rollback records. Subscription/export links derive their current identity from the account rather than stale stored URI credentials, with correct URI escaping for special password characters. Unchanged credentials retain independent node values.

Final testing and remaining protocol/SSH account migrations are pending.

# Managed SSH password changes from the account form (validation pending)

The existing SSH password field now participates in guarded cluster edits. Nodes accept only their managed sv account, validate the password and update the actual Unix account through chpasswd stdin. Disabled/expired accounts remain denied. Synchronous rollback and root change-record recovery restore the prior per-node Unix password as well as client state, preventing an old displayed credential from diverging from the running account. Unchanged passwords retain node-specific values. Administrative SSH accounts and usernames are not changed; managed username migration remains outstanding.

Actual SSH authentication, interruption recovery and final local tests remain unverified.

# Installed Xray protocol membership changes (validation pending)

Account editing now updates membership in installed VLESS/Trojan protocols through the guarded cluster transition. Each node checks installed protocol availability and preserves unchanged SSH/WireGuard memberships. Actual Xray client lists are regenerated. Returned subscriptions/export profiles rebuild links from current memberships, credentials and ingress instead of retaining removed links or omitting newly enabled protocols. Frontend protocol identity normalization fixes unchecked existing live memberships caused by mixed display/server names, while preview keeps its original display values. Cluster recovery compares structured prior field values for protocol arrays.

SSH/WireGuard account membership migration, advanced Xray listener migration and final tests remain outstanding.

# WireGuard membership within existing cluster accounts (validation pending)

Account editing can now add or remove WireGuard membership without creating a separate account. Each node allocates a managed address and generates its own peer credentials when adding; removing clears WireGuard credentials/configuration while preserving other protocols. Requested addresses are checked locally. Generated/removed fields participate in the existing guarded root change records and Windows cluster rollback checks, including recovery of prior absence. The two existing WireGuard selection controls are synchronized in live mode, and an empty new-peer address requests server allocation.

Removing the final account protocol remains an explicit account-delete operation. SSH membership migration and final tests remain pending.

# Operation-owned Unix SSH account cleanup (validation pending)

New managed SSH users now carry a creation-operation marker in their Unix account comment and root client metadata. Cleanup checks the generated username, marker and non-system UID before locking and deleting the Unix account; an absent account is idempotent, while mismatched ownership blocks deletion. Client creation failure and durable creation discard use this verification. This supplies ownership evidence required for adding/removing SSH membership during guarded account changes. Legacy creation records retain their existing cleanup path.

SSH membership mutation integration and final tests remain pending.

# Adding managed SSH access to an existing guarded account (validation pending)

Protocol edits can now add initial SSH membership to an account through a guarded transition. Each node generates its own managed Unix username/password and records the operation-owned planned user before useradd/chpasswd. Root change recovery removes only that marked newly created user when restoring prior absence. Records with pending added SSH users are retained rather than expiring and leaving orphan accounts. Cluster rollback checks generated SSH fields. Windows standalone account operations now use the same guarded coordinator/journal path as multi-location operations.

SSH removal/transport switching, browser-initiated guarded migration and final verification remain outstanding.

# Removing managed SSH membership from guarded accounts (validation pending)

Guarded protocol edits can now remove all SSH membership while retaining the account's other protocols. The Unix account is locked and active SSH sessions terminated during application; credentials are removed from the account state. Root recovery keeps the original credential/user details for restoration. Only after the cluster commits does cleanup verify ownership, confirm the Unix username is no longer referenced and delete the retired user. New users use their creation marker; legacy managed users require a non-system UID and sorna-vpn group membership. Pending SSH retirement records do not silently expire.

SSH transport switching, browser migration and final testing remain pending.



## 2026-10-06 — SSH transport authorization and shared-profile locking

Dedicated direct and TLS SSH listeners now use separate access groups. The TLS backend has a private loopback port, preserved on reinstall, and stunnel targets that listener. Account apply reconciles ACTIVE users against each transport group and terminates sessions when a grant is removed. Guarded transport changes preserve the Unix account and update transport/port/SNI metadata; existing journal rollback restores protocol grants through the common apply path. Service health and restart lists include the TLS backend. Foreign members in dedicated access groups cause an explicit failure. Provisioning runs the common account apply after installing the listeners. Existing installations need reprovisioning to receive the new listener configuration.

Shared profile export copies state under the lock and then fetches sources outside it, preventing self-source requests from waiting on the coordinator lock. These source changes have not received final regression tests or real Ubuntu verification. Official SSH configuration reference: https://man.openbsd.org/sshd_config (AllowGroups).


## 2026-10-06 — Installed country routing presets

Country routing inventory now reads the installed, release-verified Xray geoip.dat and geosite.dat files using the pinned release protobuf layout. It returns actual per-country dataset counts, SHA256-derived versions and file timestamps, rather than prototype counts. IR/CN/RU presets and the global default profile are wired to authenticated updateCountryProfile RPC in the Windows bridge and web panel. The existing card layout is retained. Mode/DNS controls await authoritative server results and report failures.

Applying a profile preserves manual rules, puts country rules ahead of the managed default, verifies required outbound tags and available GeoIP categories, and runs the actual Xray configuration validator before replacing state and restarting the service. Geosite categories are used when present; otherwise the country's TLD is used without inventing a domain list. Routing rule edits retain the separately managed country presets. Global profile DNS uses global settings; regional split/local DNS uses the server's system resolver, not an assumed domestic DNS service. Freedom outbounds use the built-in DNS with targetStrategy=UseIP so configured DNS selection participates in outbound resolution.

A root-private prepared/committed journal restores interrupted profile changes or completes committed state. Recovery refuses to overwrite a newer Xray configuration and runs before Xray startup through the provisioned systemd dependency. No final regression tests or real Ubuntu/network verification have been run for these changes yet. These are server Xray outbound rules, not client-side split tunneling, and do not configure WireGuard or SSH packet routing. Country-specific domestic resolvers and automatic dataset refresh are still pending. Manual override counters are not implemented yet.

Official references:
- https://raw.githubusercontent.com/XTLS/Xray-core/v26.3.27/app/router/config.proto
- https://xtls.github.io/en/config/routing.html
- https://xtls.github.io/en/config/dns.html
- https://raw.githubusercontent.com/XTLS/Xray-core/v26.3.27/infra/conf/freedom.go

SSH follow-up: disabling a direct listener now revokes its per-user group permissions, including for locally relayed tunnel connections, and rollback reapplies the previous grants. Inventory checks the independent TLS backend rather than deriving TLS health from the direct listener. The existing user edit listener selector maps to actual transport membership; an SSH checkbox covers either installed SSH transport. Private TLS backend port allocation excludes managed public/service ports.


## 2026-10-06 — Autonomous Ubuntu certificate coordinator

Multi-location TLS installation now configures a main-node systemd timer to distribute renewed public-domain TLS certificates without requiring an open Windows session. The coordinator generates its own root-private Ed25519 service key. It does not store administrator passwords or private SSH keys. The installer authorizes that key on each secondary management account with OpenSSH restrict and a fixed forced command. The remote worker only permits node identity, certificate inventory and certificate application. Existing management keys are retained; symlinked SSH paths and custom AuthorizedKeysFile configurations are explicitly refused rather than silently changed.

The Windows verified SSH handshake exposes the actual public host key to the installer. Those already verified keys become the coordinator's private known_hosts file. OpenSSH uses strict host-key checking, an isolated configuration, the dedicated identity and bounded connections. The main node probes delegated node identity, certificate domain and ownership before enabling the hourly timer. Setup errors restore previous coordinator configuration, host pins, units and timer flags; a partial failed installer authorization remains restricted to the certificate worker. Shared certificate validation, hostname checks and activation readback reuse the installed root control plane. Per-node failures are recorded without certificate private keys, retried on the next scheduled run and available in the coordinator journal. Concurrent coordinator executions are excluded with a file lock.

Existing Windows renewal is retained as an additional path. Real Ubuntu forced-command/sudo behavior, systemd scheduling and ACME renewal are not yet verified. A clean reinstall is needed to configure this new source on existing servers. Autonomous tunnel-certificate rotation and complete server-to-server client coordination remain pending. Final tests and Windows packaging have not run for this change.

Official delegated-key reference: https://man.openbsd.org/sshd.8 (authorized_keys restrict and command options). The timer uses OnBootSec and OnUnitActiveSec with a randomized delay; configured interval is one hour.


## 2026-10-06 — Reinstallation preserves installed state and checks all assignments first

Read-only Ubuntu preflight now returns only public installed assignments (protocol IDs, listener ports, panel domain/port/TLS). The Windows installer compares those assignments on every enabled location before invoking any provisioner, so a mismatch on a later node is caught before package or service changes begin on the main node. Changing these assignments still requires the corresponding migration workflow; preflight does not silently perform one.

Reinstallation retains the existing WireGuard configuration, including peer sections, interface addresses, MTU and owned hooks, after validating its configured key and port against the managed key and installation assignments. It no longer reconstructs a default interface over an existing configuration. It checks wg-quick strip before stopping the service and keeps the managed disable state. Existing clientIngressHost is retained when panel settings are regenerated, preserving tunnel profile endpoints. Account reconciliation subsequently restores desired runtime peers and SSH access groups.

A regression case was added for a secondary-node domain mismatch and connection cleanup. It has not been executed in this implementation phase; final debugging remains pending. Ubuntu service recovery and actual reinstall behavior are unverified.


## 2026-10-06 — Installed account creation and chosen SSH credentials

The existing add-client form now loads installed protocol, Xray, WireGuard and SSH inventories before opening in live mode. Its initial selections follow enabled installed protocols rather than the preview presets. The quota field accepts zero and defaults to unlimited in live mode; nonzero quotas remain explicitly unsupported until the accounting/enforcement implementation is completed. The form catches creation failures and prevents duplicate submits. Success text describes the account operation rather than claiming all cluster listeners were synchronized.

New WireGuard keys are generated on Ubuntu when the account is saved. Live creation does not generate or send preview public/private/preshared keys; an empty peer IP lets the server allocate an unused address. The existing key button indicates server-side generation through the existing toast. Password randomization uses crypto.getRandomValues with rejection sampling and produces 20 characters. SSH transport/enable and WireGuard enable controls are reconciled into canonical protocol membership.

The control plane now honors validated chosen SSH usernames (the reserved sv namespace, at most 30 lowercase/digit/underscore characters), SSH passwords and Trojan passwords on creation. It checks a requested Unix username is available before creating a recovery intent or Unix account. Owned-account cleanup and session management accept the new managed namespace while legacy cleanup without a creation ownership marker remains limited to the original sv plus twelve hex characters. New usernames retain the root-generated creation marker used by guarded rollback. Account names, notes, protocol arrays, unlimited limits and future UTC expiration are validated; user notes are preserved instead of filled with implementation-status text.

These source changes have not been finally typechecked, tested, rendered or packaged yet. Real quota/device/session enforcement, SSH username migration for existing accounts and full advanced listener membership remain pending.


## 2026-10-06 — Real Xray/WireGuard traffic accounting foundation

Provisioning enables the pinned Xray StatsService and per-user uplink/downlink/online policy at user level zero. The installed root control plane reads user traffic with the official xray api statsquery CLI and WireGuard traffic with wg show sorna0 transfer. API addresses remain IPv4 loopback and root-only through the existing owner firewall rule. Responses are validated; counters are not reset after queries.

Cumulative client totals and source observations are durably stored in client-usage.json independently from editable client revisions. Xray process identity includes boot ID, PID and process start time; WireGuard identity includes boot ID and interface index. Counter increases are accumulated as deltas, while a reset or new service epoch accounts the new counter value. WireGuard key rotation keeps accumulated totals and retires old source keys. Existing counters are captured before normal client reconciliation restarts Xray, and before reinstall changes service state. Background account maintenance and client inventory refresh also collect counters. The first observation includes the currently available lifetime counters; trackingStartedAt identifies the start of persistent collection. Unexpected power loss or traffic between a final snapshot and a service restart can still lose an unpersisted interval; strict crash-safe quota enforcement is not yet complete.

Live client results expose measurement availability and exact byte totals as decimal strings. Cluster inventory sums node consumption and marks the aggregate unavailable unless every participating node has complete measurement. The existing client usage cell displays a dash for unavailable measurements and infinity for unlimited quota without changing its layout. Accounts with SSH remain incomplete because SSH byte accounting has not yet been implemented; their partial Xray/WireGuard totals are not presented as complete consumption. Nonzero quota/device/session requests remain explicitly rejected until all required enforcement paths are implemented.

These changes have not received final regression tests or real Ubuntu validation. This is accounting code, not a claim that quota enforcement is complete.

Official pinned statistics implementation: https://raw.githubusercontent.com/XTLS/Xray-core/v26.3.27/main/commands/all/api/stats_query.go and schema https://raw.githubusercontent.com/XTLS/Xray-core/v26.3.27/app/stats/command/command.proto . Policy reference: https://xtls.github.io/en/config/policy.html .


### 2026-10-06 — Accounting snapshots on service changes

The shared remote command path captures client usage before managed Xray or WireGuard stop/restart/disable operations. WireGuard peer reconciliation captures the old peer counters before syncconf changes keys or removes peers. The provisioned Certbot reload hook also captures usage before restarting services. This extends the previous snapshot coverage to routing edits, certificate reloads, manual restarts and listener toggles. Counter collection failures still mark measurement unavailable; complete SSH accounting and quota enforcement remain pending. These changes have not received final tests.


### 2026-10-06 — Verify SSH identity before password and transport grants

Managed SSH password changes and ACTIVE transport grants now verify the Unix account against its root-owned creation operation marker. Missing or replaced accounts fail before password or group changes. Legacy records without a marker remain restricted to the original username namespace, UID >=1000 and membership in sorna-vpn. This does not complete SSH accounting or all status-transition identity checks; final tests remain pending.


### 2026-10-06 — Owned identity on SSH status transitions

Account status changes, expiry, edit/deletion rollback and creation cleanup now pass the actual managed client identity into SSH account locking/unlocking. The helper checks that its target username matches that identity and verifies the operation marker or legacy ownership before invoking usermod. This extends the previous checks beyond password changes and transport grants. Idempotent owned Unix account removal retains its existing absence check. Final regression testing remains pending.


## 2026-10-06 — Single-node Xray/WireGuard quota enforcement

New accounts using only measured Xray/WireGuard protocols may now specify a validated traffic quota. Creation verifies live accounting availability before changing the account. Positive quotas for SSH or multiple assigned locations remain explicitly rejected until their full accounting/coordination is implemented. Protocol edits cannot add an unmeasured SSH transport to a quota-limited account. Background maintenance compares durable byte totals against the configured GB quota every 30 seconds and marks exhausted accounts SUSPENDED, then reconciles actual Xray clients and WireGuard peers. If full accounting becomes unavailable, the limited account is also suspended with an explicit accounting-unavailable reason. Unlimited accounts are unaffected by quota checks.

This is periodic enforcement: traffic may exceed the threshold during the polling interval, and crash-safe strict byte limits are not claimed. Quota editing/reset, shared multi-node enforcement, SSH accounting and device/session enforcement remain pending. Final regression and Ubuntu tests have not run.


### 2026-10-06 — Quota editing through guarded account updates

The existing account edit quota field now sends trafficLimitGb through the guarded update path. Remote validation checks the resulting protocol membership and live accounting availability; rollback retains the original quota through the existing client change journal. Windows rejects a positive shared quota when the account exists on multiple nodes before mutating any node. Device/session limits and shared quotas remain pending; changes have not received final tests.


### 2026-10-06 — Validate quota before account activation

Explicit activation of a limited account refreshes measured usage and rejects activation if accounting is incomplete or the resulting quota is already exhausted. The check runs before writing the client edit journal or changing runtime credentials/listeners. Increasing the quota in the same guarded update can permit activation when measured consumption is below the new threshold. Final tests remain pending.


### 2026-10-09 — Durable single-node traffic reset recovery

Windows persists the traffic-reset operation ID and account revision before invoking the root RPC. Reconnection verifies the saved endpoint and node identity, then repeats the same operation ID; the server acknowledges a previously completed reset without clearing subsequently measured usage. Unacknowledged requests retain the journal and block later account mutations until recovered. A recovery regression test was added; it has not yet run. Shared multi-node reset and complete SSH accounting remain incomplete.


### 2026-10-09 — Standalone web account creation recovery

All standalone createClient requests now persist a root-owned creation intent before changing SSH accounts or protocol membership. Subsequent RPC/background maintenance commits an already persisted matching account, or reconciles the previous account inventory and removes owned unfinished SSH state. A newer account operation blocks destructive recovery. Native cluster intents remain owned by the Windows coordinator. Successful standalone creation clears its intent; incomplete rollback retains it. Five recovery regression cases were added but have not run. This does not provide an HTTP client retry/idempotency key: a user submitting a fresh request after a lost successful response can still create another account.


### 2026-10-09 — Web creation network retry identity

Live web RPC clients attach a random creation operation and retry a network-rejected fetch once using exactly the same serialized request. The root control plane stores the operation and canonical request digest on the account, returns the existing profile on an identical retry, and rejects reuse for different request fields before account creation. Internal retry metadata is stripped from returned profiles. HTTP errors and other mutations are not automatically retried. Reload/manual resubmission creates a fresh operation and is not deduplicated; deletion also removes the account-level deduplication record. Two server-side regression cases were added but have not run.


### 2026-10-09 — Installed WebSocket path editing

The existing Xray inbound editor can apply WebSocket path changes alongside listener activation/sniffing. Root validates the path and installed transport, runs the actual Xray candidate configuration check, restarts and checks service health, and restores prior configuration on runtime failure. Generated account links read the installed active/disabled inbound path instead of a hard-coded value. Saving Xray listener activation now preserves disabled non-Xray protocols. Listener creation/removal, port/transport-type/key migrations and durable crash recovery of this change remain incomplete. Three regression tests were added but have not run. Official reference: https://xtls.github.io/en/config/transports/websocket .


### 2026-10-09 — Durable Xray inbound change recovery

Activation, sniffing and WebSocket path changes now save a prepared root-owned journal containing old/new Xray, disabled-listener and settings state before replacing any file. Successful engine validation/restart/health readback commits the journal. Interrupted prepared changes restore prior state; committed changes retain new state. Recovery checks every tracked file against both recorded generations before writing, preserving newer external edits. Runtime recovery validates/restarts/checks Xray; pre-start recovery restores files without recursively starting services. Failed recovery retains its journal. Four regression cases were added, not executed. Port, transport type, key and listener inventory migrations remain pending.


### 2026-10-09 — Optimistic concurrency for Xray inbound changes

Installed inbound inventory returns a canonical SHA-256 revision over active configuration, disabled listeners and settings. The live editor retains the inventory revision and sends it on apply. The root RPC requires that revision and rejects stale state before generating candidates, writing journals or touching services. All inventory rows must agree on the revision; missing old-server revision fails explicitly. Three regression cases were added, not executed. This guard prevents concurrent cooperative control-plane writes while the root state lock is held; arbitrary external file writers do not participate in that lock.


### 2026-10-09 — WebSocket host and early-data controls

Existing WebSocket host and early-data controls are wired to guarded/durable inbound changes. Host is validated and stored using the dedicated host field, preserving unrelated headers; profile URLs include the same host. The boolean early-data control adds/removes the ed query parameter using 2560 bytes while preserving other path parameters. Inventory parsing reads dedicated host and actual early-data state. Two regression cases were added, not executed. Reference pinned to installed engine: https://raw.githubusercontent.com/XTLS/Xray-core/v26.3.27/infra/conf/transport_internet.go . This does not implement other transport-type migrations or assert real CDN interoperability.


### 2026-10-09 — Installed Xray TLS controls

TLS min/max versions (1.2/1.3), ALPN and rejectUnknownSni are wired through the existing editor and guarded/durable change path. Validation rejects reversed/unsupported versions, invalid or duplicate ALPN entries, incompatible WebSocket ALPN and arbitrary certificate/path options. Managed certificates remain intact. Generated TLS profile URLs include configured ALPN. Inventory uses HTTP/1.1 as the WebSocket default. Three regression cases were added, not executed. Pinned engine source: https://raw.githubusercontent.com/XTLS/Xray-core/v26.3.27/infra/conf/transport_internet.go . Domain/certificate migrations and other transport migrations remain incomplete; real TLS handshakes remain unverified.


### 2026-10-09 — REALITY target/server-name controls

The existing REALITY destination and server-name controls now use guarded/durable inbound changes. Root checks transport ownership, target hostname/port syntax and bounded server-name lists, preserves private keys/short IDs, and validates the candidate with the installed engine. Generated links select the first actual installed serverName instead of a fixed Microsoft SNI. Three regression cases were added, not executed. Reachability, TLS compatibility and certificate coverage of the selected camouflage destination have not been verified. REALITY key/short-ID rotation, fingerprint/client preferences and other listener migrations remain incomplete. Pinned schema reference: https://raw.githubusercontent.com/XTLS/Xray-core/v26.3.27/infra/conf/transport_internet.go .


### 2026-10-09 — Verified DNS exception rollback

DNS exception rollback now retains proxy enabled/disabled and active/inactive states, removes newly created enablement links before deleting its unit, checks restored runtime state and resolver health, and reports incomplete rollback instead of silently ignoring failures. Live configureDns saves panel settings inside the provisioning rollback boundary so persistence failure restores resolver configuration. Two regression cases were added, not executed. Power-loss recovery is still incomplete: this path has no durable DNS transaction journal, and replaced dnsproxy binaries are not restored.


### 2026-10-09 — DNS validation before mutation

Provisioning and live configureDns share root-side validation for presets, strict boolean flags, bounded IP lists and custom encrypted endpoints. Unsupported encrypted system/NextDNS presets fail before inspecting/changing services, rather than failing after downloading/installing a proxy. Explicit custom DoT supports an optional port; HTTP DoH, credentials, control characters and fragments are rejected. DNS proxy upstream values escape systemd percent/dollar expansion; bootstrap addresses include explicit port 53 and bracketed IPv6. Five validation cases were added and earlier rollback fixtures updated, not executed. Sources: https://raw.githubusercontent.com/AdguardTeam/dnsproxy/v0.86.0/README.md and https://github.com/systemd/systemd/blob/main/man/systemd.service.xml . Durable power-loss DNS recovery remains incomplete.


### 2026-10-09 — Durable DNS configuration transaction

DNS changes persist a root-only fsynced prepared record before altering resolver/unit configuration. The record retains prior proxy active/enabled state and, for live updates, old/expected panel settings. Successful verification and persistence mark committed; interrupted prepared changes restore configuration/runtime on subsequent control-plane startup/RPC/maintenance. Failed recovery retains the journal; newer panel settings block recovery before any file/service changes. Committed records only clear their journal. Three recovery cases were added and fixtures updated, not executed. This transaction still does not restore a replaced dnsproxy binary or detect external edits to managed DNS files; those boundaries remain pending.


### 2026-10-09 — DNS proxy binary transaction

Encrypted DNS changes retain a private fsynced binary backup and its digest before replacement. The verified archive binary is bounded, hashed into the prepared journal and atomically installed so the running executable is not truncated in place. Recovery validates backup identity and refuses an unrelated newer executable before restoring prior bytes/mode and restarting the proxy. Committed/rolled-back cleanup can retry safely; completed rollback is marked before removing its backup. Three binary recovery cases were added, not executed. External edits to resolver/unit files and orphan backups from interruption before initial journal persistence remain limitations.


### 2026-10-09 — Global per-user SSH connection limit

The existing SSH daemon session-limit field is wired to setSshSessionLimit over web/native RPC. It persists an integer 0..1000, runs enforcement immediately and during 30-second maintenance, and keeps oldest authenticated SSH connections per managed username while closing excess connections through the existing pidfd/UID/process-title safeguards. Termination now also verifies the managed account creation identity. Inventory reports the configured limit and reinstall retains it. Other daemon edits are explicitly rejected in this save path. Three regression cases were added, not executed. This is periodic authenticated-connection reclamation, not immediate authentication admission or per-channel MaxSessions enforcement. Individual client overrides, device limits and multi-node shared session limits remain incomplete; Linux process behavior remains unverified.


### 2026-10-09 — Dedicated SSH banner controls

Existing daemon save supports banner and global per-user connection limit through web/native RPC. Banner UTF-8 size/control characters are validated, both dedicated SSH configurations are checked with sshd, only previously active services restart, and a prepared/committed root journal enables exception/interruption recovery with newer-file/settings guards. Reinstall retains the banner; dedicated SSH services now order after state recovery at boot. Admin SSH configuration is not part of the tracked files. Three regression cases were added, not executed. Official Banner semantics: https://man.openbsd.org/sshd_config . Other daemon/port/Dropbear/BadVPN/WebSocket migrations remain incomplete.


### 2026-10-09 — First current-source local regression pass

After the user offered a real test server, current local checks ran: TypeScript noEmit passed; 22 Node tests passed; Python ran 182 tests and reported 15 failures plus 12 errors. This is not a passing release gate. Inspection identified stale fixture contracts (configuration revisions, independent TLS backend and new recovery reads), missing Linux mocks and a real profile-generation dependency on domain state for WireGuard-only clients. That unnecessary Xray dependency was removed and the first contract fixtures updated; Python has not been rerun after these fixes. Remaining failures are being investigated before server deployment. No server endpoint/credentials have been received and no remote changes have been made.
