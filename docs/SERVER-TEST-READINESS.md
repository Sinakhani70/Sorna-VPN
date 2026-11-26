# Server test readiness (2026-11-26)

Status: **local readiness verified; no real server has been touched.**
Per `AGENTS.md`, real provisioning needs a disposable lab server or explicit confirmation.

## Verified locally (this build)
| Check | Result |
|---|---|
| Node tests (`npm test`) | 154/154 pass |
| Typecheck (`npm run lint`) | 0 errors |
| Python tests (WSL Ubuntu, Python 3.14) | 573 run, 572 pass, 1 skipped |
| Frontend build | OK; main chunk 664 kB (was 1.47 MB) |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Windows installer | `artifacts/windows/Sorna VPN Setup 0.0.0.exe`, source match 77 files (gitignored, not on GitHub) |

## Not yet verified (needs a real lab server)
- Installed setup on a clean Windows machine (`installedSetupTested: false`)
- Fresh multi-host installation (`freshMultiHostInstallationTested: false`)
- Native protocol modes on a live host (`nativeModesVerifiedThisBuild: false`)
- Live validators in `scripts/validate-*.cjs` and `scripts/live-*.cjs`

## Requirements for the lab server
- Disposable Ubuntu server (fresh install, nothing production on it), root or passwordless sudo
- Public IPv4, SSH reachable, ports free: 22 (or custom), 80/443 for certificates, 2055 for the web panel
- A second disposable server for tunnel and multi-location tests (optional)
- Enter SSH credentials only into the Sorna installer UI. Never commit them or paste them into chat.

## Suggested order
1. Install the built setup on Windows, or run `npm run desktop`.
2. Installer wizard: preflight, then a single-node install.
3. Run the read-only validators first: `validate-preflight-ports`, `validate-panel-readonly-http`, `validate-admin-session`.
4. Add protocols, then tunnels, then run the matching `validate-*` scripts.
5. Record results in `PROJECT_STATUS.md`.

## Known deferred items
- `remote/control_plane.py` is 4698 lines; splitting it is a separate, bounded phase.
- Frontend TypeScript services have almost no tests (needs a TS-capable test runner).
- `tunnel-renewal.cjs` has no direct unit test.
- 6 moderate `minimatch` advisories in build-time tooling (electron-builder); fixing needs a breaking downgrade.
