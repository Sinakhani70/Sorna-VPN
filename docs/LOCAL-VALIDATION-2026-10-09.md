# Local validation checkpoint — 2026-10-09

After the APT change, the full suite passed: 184 Python tests, 22 Node tests, and TypeScript checking. Desktop DoH validation was then aligned with Ubuntu to reject single quotes, fragments, control characters, and oversized URLs before opening SSH; all 7 installer tests passed after that edit. Windows packaging has been started; this statement does not establish packaging success or live Ubuntu validation.

Package index handling now uses `apt-get --error-on=any update` so transient repository failures cannot silently complete the update step. A new integration-style test runs the provisioning entry point with a simulated Ubuntu host and failed APT subprocess: no upgrade/install command follows and no update-completed event is emitted. This test passed; no live APT invocation was performed. Official reference: https://manpages.ubuntu.com/manpages/jammy/man8/apt-get.8.html (`--error-on=any`).

Latest checkpoint: all 183 Python tests passed (exit code 0, 22.621 seconds), including the DNS quote validation change. Reinstallation now also invokes pending DNS, SSH daemon, and Xray inbound recovery before package/provisioning steps. The suite does not prove this complete sequence on a real Ubuntu host.

- Full Python regression: 182 tests passed, exit code 0 (20.637 seconds). Captured in `.local-python-regression.log` before the subsequent DNS input change.
- Subsequently rejected single quotes in custom encrypted DNS endpoints, because endpoints are placed in a systemd command line. All 14 DNS rollback/input tests passed after this change, including the new rejection-before-mutation test. Full regression after this additional change has not yet run.
- Updated older fixtures to provide actual settings files, complete SSH provisioning input, and simulated systemd state/readback. WireGuard cases assert rollback restores active/enabled state and retains the recovery journal if recovery fails.
- Vite production build passed. Local HTTP endpoint returned 200.
- Desktop launched outside the restricted execution environment; Windows reported a responding `Sorna VPN` window. Restricted execution previously failed on Electron Windows permissions. No renderer screenshot or installed-artifact test was performed at this checkpoint.
- Real Ubuntu SSH, installation, firewall behavior, protocol traffic, and two-server standard/reverse tunnels remain unverified. No server details or credentials have been received in this chat.
- This checkpoint does not establish completion of the broader implementation gaps or production readiness. Existing status/gap reports still need a complete reconciliation against current code.

Authentication frontend checkpoint: TypeScript passed; full 23-test Node suite passed. Added session-expiry regression afterward; both web RPC tests passed. Production build passed (index-BtkQnkv7.js). Initial live reads/polling now wait for runtime detection and authenticated state. HTTP 401 signals login and propagates failure instead of returning an invented empty inventory.


2026-10-10: full 25-test Node suite PASS, TypeScript PASS, production build PASS (index-CtH85Xqo.js). Managed-domain regression verifies server inventory is used and simulated provider/certificate operations never run in live mode. Installed certificate revoke now explicitly reports incomplete implementation without deleting only frontend state.


2026-10-10 logout checkpoint: 186 Python tests PASS, including current-session revocation, preserved independent session, idempotent logout and cookie expiry. TypeScript and web build PASS. Browser initial rendering waits for runtime detection, preventing preview telemetry flash during normal health detection.


2026-10-10 Windows packaging checkpoint: npm run package:win completed successfully. NSIS artifact: artifacts/windows/Sorna VPN Setup 0.0.0.exe, 113306581 bytes, SHA256 49ABBF59A9C9D4866C0BCC1F20A4152E7C270005C8B5B5B4B01E4F4DC38D6491. Bundled remote/control_plane.py, desktop/main.cjs and dist/index.html matched current sources byte-for-byte. ASAR SHA256 e8ace528764ec91e74367fc4b63bdd2c5161d69070ae883ca8c129f9f78949b0. SHA256SUMS.txt refreshed. Installing/running this exact new artifact and visual acceptance are still unverified; packaging does not establish full panel readiness.

2026-10-10 user-requested web-login UI change: removed the optional 2FA/TOTP field and unused component state. Existing backend password authentication had no TOTP validation; no enabled second-factor policy was disabled. TypeScript and production build passed (index-CteQ-ygO.js). Existing Windows artifact predates this UI-only change and will require rebuilding before final release.

