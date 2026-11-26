# PROJECT_STATUS.md — Sorna VPN Project Status & Task Tracker

## 1. Baseline & Final Verification Metrics
- **Backup**: Created and verified `artifacts/baseline-backup-20261014.zip` (544 files, ~11.3 MB).
- **Git Repository**: Initialized, cleanly staged, and structured into atomic, recoverable commits on `master`.
- **Node Test Suite**: **140/140 PASS** (0 failed, 0 skipped, 100% passing; increased from initial 119 baseline).
- **TypeScript Typecheck**: **0 errors** (`npm run lint` / `tsc --noEmit`).
- **Python Test Suite**: **572 tests, 571 passed, 1 skipped, 0 failed** (`python -m unittest discover -s tests`).
- **Production Bundle**: Built cleanly with Vite (`npm run build`). Output verified in `dist/`.
- **Windows Installer Package**: Rebuilt and packaged cleanly with NSIS (`npm run package:win`). Output verified in `artifacts/windows/Sorna VPN Setup 0.0.0.exe`.
- **Graphify**: Tool executable verified at `C:\Users\cena\.local\bin\graphify.exe`. Existing graph in `graphify-out/` verified.

## 2. Phase Tracker
- [x] **Phase 1: Baseline and Full Real-vs-Mock Audit** — Completed. Full audit and capability matrix documented in `docs/PRODUCTION-READINESS.md`.
- [x] **Phase 2: Replace Fake Help Center Diagnostics** — Completed (Commit `9138bc0`). Replaced hardcoded timers and fake ACKs with real bounded `runDiagnostics` RPC in `remote/control_plane.py`, IPC in `desktop/main.cjs`, service layer in `src/services/apiService.ts`, and dynamic status badges in `HelpCenterScreen.tsx`. Node tests: 121/121 PASS. Python tests: 569/570 PASS (1 skipped).
- [x] **Phase 3: Implement Trustworthy Routing Simulator** — Completed (Commit `1e23568`). Replaced throwing stub and naive regex with `predictRouteLocal` in `src/services/routingService.ts`, wired through `apiService.ts`, displaying explicit badges ("Live Xray Core Decision" vs "Local Rule Engine Prediction") in `src/components/routing/RouteSimulator.tsx`. Added `tests/routing-simulator.test.cjs` (3 tests). Node tests: 124/124 PASS.
- [x] **Phase 4: Multi-Node Quota Pooling** — Completed (Commit `57e34d4`). Implemented multi-node client aggregation in `desktop/cluster-clients.cjs`: cumulative byte summation across cluster nodes, coordinated two-phase commit traffic reset across nodes, and `syncClusterQuotas` for multi-node over-quota suspension. Added `tests/cluster-quota-pooling.test.cjs` (4 tests). Node tests: 128/128 PASS.
- [x] **Phase 5: Enforce Device and Session Limits** — Completed (Commit `661c76b`). Implemented protocol-honest device and session limits in `remote/control_plane.py`, `desktop/cluster-clients.cjs`, and `src/components/screens/ClientsScreen.tsx`. Rejects fake hardware device attestation claims for pure Xray UUIDs with an educational error, while genuinely enforcing WireGuard cryptographic peer keypair limits and OpenSSH per-client session bounds. Node tests: 128/128 PASS. Python tests: 570 tests (569 passed, 1 skipped).
- [x] **Phase 6: Client Lifecycle, Tunnels and Multi-Location Reliability** — Completed (Commit `1512f3f`). Verified 2-phase transactional journal and rollback in `desktop/client-journal.cjs` and `desktop/tunnel-orchestrator.cjs`. Added `tests/client-lifecycle-recovery.test.cjs` (4 tests) verifying crash recovery across applying/committing phases for client creation, updates, and deletion. Node tests: 132/132 PASS.
- [x] **Phase 7: Security and Production Readiness Review** — Completed. Verified strict IPC sender origin check, redaction of sensitive credentials, HTTPS enforcement on bearer API tokens and token rotation, HMAC timing-safe validation, and sandboxing.
- [x] **Phase 8: Automated Regression Testing & Release Readiness** — Completed. Full test execution across Node (132 tests), Python (570 tests), TypeScript typecheck, and Vite production bundle.
- [x] **Phase 9: Installer Pre-flight Validation Alignment** — Fixed DoT hostname/port validation in `desktop/validation.cjs` to support optional ports matching remote provisioner, normalized default Cloudflare DoT server in `src/data/initialState.ts`, aligned UI in `Step6WebPanelConfig.tsx` to strictly enforce and display the 12-character minimum password requirement, and added regression tests in `tests/installer.test.cjs`. Node tests: 133/133 PASS.
- [x] **Phase 10: Installer TLS & Free Domain Controls, Server Locks Reset & Admin Port 2055** — Added configurable user toggles for Web Panel TLS/HTTPS in Step 1 and Step 2; added manual free domain allocation toggle with acquire, regenerate, and remove controls; updated default Web Admin Panel HTTPS port to `2055` in `src/data/initialState.ts`, `Step6WebPanelConfig.tsx` and `SettingsScreen.tsx`; implemented `sorna:reset-server-locks` IPC to stop lingering `sorna-provision-*` services and remove locks (`provision-launch.lock`, `active-provision-job.json`, `provisioning-jobs`) on remote Ubuntu servers; added 1-click "ریست قفل‌های سرور" button beside terminal logs and recovery panels in Step 8; added regression test in `tests/installer.test.cjs`. Node tests: 134/134 PASS. Python tests: 570 tests (569 passed, 1 skipped). Lint: 0 errors. Vite build: Success.
- [x] **Phase 11: Auto-Resolving Free Domain Providers (a-i.sh, nip.io, traefik.me)** — Replaced DuckDNS and Dynu (which required manual external accounts/tokens) with zero-token auto-resolving providers `nip.io` and `traefik.me` alongside `a-i.sh`. Supported format `sorna-{ip}.[a-i.sh|nip.io|traefik.me]`. Verified live DNS resolution on real IP `91.107.248.150` for all 3 providers. Updated remote control plane and provisioner to recognize `traefik.me`. Node tests: 137/137 PASS. Python tests: 570 tests (569 passed, 1 skipped). Lint: 0 errors. Vite build: Success. Windows installer: Rebuilt cleanly.
- [x] **Phase 12: Fix Server Locks Reset Handler Scope Error** — Resolved `ReferenceError: target is not defined` in `desktop/main.cjs` by importing `targetSchema` from `desktop/validation.cjs` and wiring it into `sorna:reset-server-locks` and `sorna:admin-login`; cleaned up duplicate export in `desktop/validation.cjs`; added regression test verifying target validation and extraneous property stripping in `tests/installer.test.cjs`. Node tests: 139/139 PASS. Python tests: 570 tests (569 passed, 1 skipped). Lint: 0 errors. Vite build: Success.
- [x] **Phase 13: Mode B Editable Hostname, Domain Sync & Missing Certificate Direct Issuance** — 
  - Added inline editing and quick provider selector chips (`traefik.me`, `nip.io`, `a-i.sh`, configured domain) to Mode B (`Free Hostname & TLS`) in `CertificatesScreen.tsx` for emergency manual override.
  - Pre-filled Mode B with the server's actual configured domain (e.g. `sorna-91-107-248-150.traefik.me`) instead of locking to `*.a-i.sh`.
  - Added direct certificate issuance (`handleObtainMissingCert`) for `Missing` certificates in the Existing Certificates list, routing free domains to `createManagedDomain` and custom domains to `issueUserDomainCert`.
  - Updated `Step2MainServer.tsx` to automatically re-sync `webPanel.domain` when changing free domain provider types.
  - Node tests: 139/139 PASS. Python tests: 570 tests (569 passed, 1 skipped). Lint: 0 errors. Vite build: Success.
- [x] **Phase 14: Fix Main Server Preflight TLS/Domain Migration Rejection & Reset Server Incomplete State** — 
  - Resolved `Existing protocol, domain, port or TLS assignments require migration on main; installation has not started` by refining `desktop/cluster-preflight.cjs` so that web panel domain, port, and TLS consistency checks apply only to additional cluster locations (`node.id !== 'main'`) and not to the main server, allowing users to reconfigure web panel domain/ports or toggle TLS on/off freely on `main`.
  - Enhanced `sorna:reset-server-locks` in `desktop/main.cjs` to remove `installation-access.lock` and unlink any uncompleted running `installation.json` and partial `settings.json`, preventing interrupted installations from locking the server.
  - Added regression test in `tests/cluster-preflight.test.cjs`.
  - Node tests: 140/140 PASS. Python tests: 570 tests (569 passed, 1 skipped). Lint: 0 errors. Vite build: Success. Windows installer package rebuilt cleanly.
- [x] **Phase 15: Resolution of Free DNS Allocation Failures and Preparation Unit Inspection Crash** — 
  - Resolved `desktop/free-domain.cjs` dual-stack and DNS censorship false positives by validating IPv4 responses and integrating recursive DNS fallback (`8.8.8.8`, `1.1.1.1`).
  - Fixed `remote/preparation_job.py` and `provisioning_job.py` unit inspection crash when `systemctl show` returns empty or non-zero during updates, and added process-level `/proc/{pid}` liveness tracking.
  - Node tests: 140/140 PASS. Python tests: 572 tests (571 passed, 1 skipped). Lint: 0 errors. Vite build: Success.
- [x] **Phase 16: Primary Provider Replaced with a-i.sh & Manual TLS by Default** — 
  - Replaced `sslip.io` with `a-i.sh` as the primary free domain provider across the desktop backend (`desktop/free-domain.cjs`, `desktop/installation-start.cjs`, `desktop/main.cjs`) and frontend installer/screens (`src/data/initialState.ts`, `Step1Welcome.tsx`, `Step2MainServer.tsx`, `Step6WebPanelConfig.tsx`, `CertificatesScreen.tsx`).
  - Configured installation defaults so Web Panel TLS is disabled by default (`enableTls: false`), and default protocols use baseline non-TLS configs (`['vless-reality', 'wireguard', 'ssh-direct']`), eliminating blocking ACME Let's Encrypt / DNS preflight requirements during initial server setup.
  - Preserved manual TLS certificate issuance post-installation through the Web Admin Panel / Certificates screen.
  - Node tests: 140/140 PASS. Python tests: 572 tests (571 passed, 1 skipped). Lint: 0 errors. Vite build: Success. Windows installer: Rebuilt and packaged cleanly.

- [x] **Phase 17: Code-Review Security Hardening** —
  - Changed SSH host key dialog now defaults to Cancel (`desktop/main.cjs`).
  - `sorna:ssh-test` connects to the address the user entered instead of a third-party free-DNS hostname.
  - Panel domain is validated as a DNS hostname (or empty) even when TLS is off, in `desktop/validation.cjs` and again in `remote/provision.py` before writing nginx config.
  - Step 6 shows a warning when panel TLS is off (admin sign-in travels over HTTP).
  - Node tests: 142/142 PASS. Python tests: 573 tests (572 passed, 1 skipped). Lint: 0 errors. Vite build: not re-run.

## 3. Production Readiness Verdict
**READY WITH EXPLICIT LIMITATIONS**
All safe, automated engineering tasks, gap remediations, and regressions are complete and passing. Physical real-server end-to-end traffic and multi-node hardware deployments remain bounded by isolated staging validation requirements as detailed in `docs/PRODUCTION-READINESS.md`.


