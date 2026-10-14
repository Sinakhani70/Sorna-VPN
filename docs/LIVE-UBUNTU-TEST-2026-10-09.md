# Live Ubuntu installation test — 2026-10-09

User supplied a test server, verified its ED25519 host fingerprint through their console, and explicitly authorized installation, package upgrades, and firewall additions. Credentials are excluded from this report.

Read-only SSH checks passed: Ubuntu 22.04.5 LTS, x86_64, systemd running, privileged access, approximately 17.3 GB free. Existing x-ui/Xray, Dropbear, and Docker were detected. No existing Sorna installation or owned WireGuard/nginx configuration was found.

Selected test ports were verified bindable: VLESS REALITY TCP 18443, panel TCP 18445, dedicated VPN SSH TCP 2222, WireGuard UDP 51820. Management SSH remains on port 22. Public TLS certificate testing is pending a domain; this initial panel test uses HTTP.

The real `provisionNodes` path is running with current provision/control-plane source and built web assets. Package-index update completed successfully and package upgrade started. Overall installation, service health, and client traffic are not yet verified. No result should be inferred from this in-progress checkpoint.

Windows NSIS build completed. Installer SHA256: `FF517CDEFA52B1897E6EE981119562A94885DD92BB6BA15F0E17879F25DAD143`. Installed-artifact execution has not yet been retested.

First live attempt: package update, upgrade, dependency installation, unattended security-update setup, network tuning, DNS verification, and verified Xray download completed. Xray configuration validation failed because the subprocess did not receive `XRAY_LOCATION_ASSET`, although the service unit had it. Runtime searched `/usr/local/bin/geoip.dat` while the installer had placed the data in `/etc/sorna`.

Corrected the environment in both provisioning and control-plane subprocess wrappers. All 184 Python tests passed after the fix. Existing x-ui, Docker, and Dropbear services were confirmed active after the failed attempt. A second authorized provisioning attempt is in progress. The Windows installer hash above predates this fix and therefore is not the final release artifact.

Second attempt completed with `INSTALLATION_SUCCEEDED` and exit code 0. Installer health passed. Independent SSH readback confirmed all eight services active: sorna-xray, wg-quick@sorna0, sorna-sshd, sorna-agent, nginx, x-ui, Docker, and Dropbear. Expected protocol listeners are present; the control plane and Xray API bind only to loopback. The panel returned HTTP 200 from the Windows host on TCP 18445.

This proves this single-server installation and basic service/public-web reachability, not authenticated UI workflows, actual VLESS/SSH/WireGuard client traffic, quota enforcement, TLS certificate issuance, two-server multi-location or tunnels. Those validations remain outstanding. The generated panel administrator password was held only in installation-process memory and was not included in logs; panel access credentials must be provisioned for the user before handoff.

Live browser inspection found that the frontend initially assumed an authenticated preview session. Fixed server detection to select Web Admin and require login; removed prefilled example credentials. TypeScript, all 22 Node tests, and production web build passed. Deployed only updated web assets through pinned SSH, with index written last. Browser reload visibly showed the existing login layout with blank username/password. Authenticated login and dashboard data are still unverified, and preview/demo elements remain in other frontend routes.

Dashboard source follow-up (not deployed yet): sync now awaits real domain-data refresh and reports failure instead of a timed success message. Live mode suppresses sample handshake messages, growth percentages, upload/download totals, and cluster latency; server health rows use the actual inventory. Additional static certificate/recent-client/chart content remains to be reconciled. These edits do not establish a fully connected dashboard.

Follow-up: built and deployed the dashboard corrections, including actual certificate/recent-client inventory and suppression of the sample traffic chart in live mode. Authenticated dashboard visual verification remains pending.

Created a real test account (`cli-b237cc33139ae062`) with VLESS REALITY, WireGuard, and direct SSH. Authentication to the dedicated SSH listener on TCP 2222 passed using that managed account. WireGuard profile generation passed; actual WireGuard traffic remains unverified.

Initial REALITY traffic failed with handshake EOF using the Microsoft target. Changed target/SNI to `www.cloudflare.com:443` via the revision-guarded control-plane RPC. Retested with the official Windows Xray 26.3.27 core using the actual generated account profile: an HTTP request through SOCKS -> remote VLESS REALITY -> example.com returned the expected page. Result PASS. Updated the default target for new installations to this tested target. This evidence is specific to this host/network and does not prove universal target suitability. Private keys and account passwords were not written into this report.

Read-side RPC audit passed for 14 methods: getServers, getClients, getProtocols, getTunnels, getRoutes, getCertificates, getLogs, getCountryProfiles, getManagedDomains, getPanelAccess, getGlobalDns, getXrayInbounds, getWireguardConfig, getSshConfig. Observed one server, one client, three protocols, two route rules, and one Xray inbound. Empty tunnel/domain/certificate lists do not establish implementation or lifecycle coverage.

Frontend HTTP compatibility fix: account creation now generates its 128-bit operation ID using Web Crypto getRandomValues, rather than secure-context-only randomUUID. The new regression test simulates absence of randomUUID and a lost acknowledgement and verifies retry uses the identical operation/body. Test passed. This source change is not deployed yet; authenticated browser creation remains outstanding.

Live account status lifecycle passed on the explicit test account: control-plane updateClientStatus(DISABLED), actual Windows REALITY request rejected, updateClientStatus(ACTIVE), actual request returned expected example.com content. The account was left ACTIVE; restoration executes in finally. This confirms real status enforcement for this VLESS account, not every other mutation or protocol.

Production web build passed after the HTTP operation-ID fix and deployment returned WEB_ASSETS_UPDATED. Final authenticated-browser creation and user credential handoff still remain outstanding.

Real kernel WireGuard namespace test passed using the generated test-account private/public/PSK material: handshake verified, external example.com response validated, and bidirectional counters increased (1500 RX / 916 TX bytes on the temporary client). The client namespace had only a default route through its WireGuard interface. Its encrypted UDP socket remained in the host namespace, following the official WireGuard namespace technique: https://www.wireguard.com/netns/ . Temporary interface/namespace/private-key files were cleaned up and the process exited 0. This validates encryption plus this host's forwarding/NAT; it does not test public UDP reachability from Windows or a separate Internet host.

Installed control-plane HTTP authentication smoke passed on server loopback: unauthenticated request rejected (401), incorrect password rejected (401), correct temporary credentials accepted, HttpOnly/SameSite=Strict cookie present, authenticated inventory returned. Original credentials were restored in finally; the temporary session was rejected afterward. Browser UI login and final credential handoff remain unverified.


Authentication frontend gate and session-expiry handling built and deployed successfully (WEB_ASSETS_UPDATED, index-BtkQnkv7.js). This deployment result does not establish authenticated browser UI acceptance or complete panel functionality.


Installed loopback HTTP account lifecycle passed using a newly created temporary VLESS REALITY + WireGuard account. Verified same-operation create retry returns identical ID; both protocol profiles generated; name/notes/future expiry/1 GB limit edits persisted; usage reset accepted with complete protocol accounting; deletion removed the account from HTTP inventory and stored clients. Cleanup and original auth restoration run in finally. This test does not prove quota exhaustion, expiry enforcement, actual traffic for that temporary account, or browser form acceptance.


2026-10-10: deployed index-CtH85Xqo.js (WEB_ASSETS_UPDATED), preventing simulated managed DNS/certificate workflows in live mode and frontend-only installed-certificate revocation. These capabilities remain incomplete; explicit failure is not their implementation. Browser observation confirmed the live login screen was rendered, but authenticated browser testing remains outstanding.


2026-10-10 authenticated browser acceptance: actual login succeeded; inventory loaded one existing server and account. Opened Issue New Client, created Temporary browser smoke 20261010 with SSH disabled and VLESS REALITY + WireGuard enabled. UI showed Account created and two accounts. Using that exact generated account (cli-72399f0eb429c8c2), official Windows Xray traffic to example.com passed. The temporary account was then deleted via trusted SSH RPC in finally. Screenshot: artifacts/browser-account-created-20261010.jpg. This proves the browser create form plus generated REALITY traffic; not every panel option or external WireGuard UDP. Original credentials are held in a bounded helper session pending timed restoration; verify its completion before reporting restoration.


Browser auth helper exited 0 with ORIGINAL_PANEL_CREDENTIALS_RESTORED. Temporary browser account was removed. Automatic enforcement test passed for a separate temporary VLESS account: actual traffic succeeded, reducing quota to one byte led to SUSPENDED and rejected traffic; removing the limit and activating restored successful traffic; setting future expiry led to EXPIRED and rejected traffic. Temporary enforcement account removed in finally. This is VLESS single-node evidence, not SSH or shared multi-node accounting.


2026-10-10: control-plane source compiled and deployed with rollback copy plus service/HTTP health verification (CONTROL_PLANE_UPDATED). Web build index-kEbAWee0.js deployed (WEB_ASSETS_UPDATED). Installed HTTP logout smoke PASS: logged-out cookie replay rejected, re-login accepted, credential restoration invalidated the new session, original credentials restored. Browser login screen observed after reloading the new build. Browser logout button itself has not been exercised since deployment.


2026-10-10: user-requested removal of optional 2FA input deployed successfully (WEB_ASSETS_UPDATED, index-CteQ-ygO.js). Browser reload verified username/password inputs remain and the 2FA field is absent. Screenshot: artifacts/web-login-without-2fa-20261010.jpg. Backend password/session authentication unchanged.

