# PROJECT_STATUS.md — Sorna VPN Project Status & Task Tracker

## 1. Baseline Verification (2026-10-14)
- **Backup**: Created and verified `artifacts/baseline-backup-20261014.zip` (544 files, ~11.3 MB).
- **Git Repository**: Initialized, cleanly staged, and committed baseline (`chore: baseline commit before audit and production hardening`).
- **Node Test Suite**: 119/119 passing (`npm test`).
- **TypeScript Typecheck**: 0 errors (`npm run lint`).
- **Python Test Suite**: 564 passing, 1 skipped, 1 Windows path error (`python3` vs `sys.executable` in `test_runtime_module_bundle.py`).
- **Graphify**: Tool executable verified at `C:\Users\cena\.local\bin\graphify.exe`. Existing graph in `graphify-out/` verified.

## 2. Phase Tracker
- [x] **Phase 1: Baseline and Full Real-vs-Mock Audit** — Completed. Full audit documented in `docs/PRODUCTION-READINESS.md`.
- [x] **Phase 2: Replace Fake Help Center Diagnostics** — Completed. Replaced hardcoded timers and fake ACKs with real bounded `runDiagnostics` RPC in `remote/control_plane.py`, IPC in `desktop/main.cjs`, service layer in `src/services/apiService.ts`, and dynamic status badges in `HelpCenterScreen.tsx`. Node tests: 121/121 PASS. Python tests: 569/570 PASS (1 skipped).
- [ ] **Phase 3: Implement Trustworthy Routing Simulator** — Pending.
- [ ] **Phase 4: Multi-Node Quota Pooling** — Pending.
- [ ] **Phase 5: Enforce Device and Session Limits** — Pending.
- [ ] **Phase 6: Client Lifecycle, Tunnels and Multi-Location Reliability** — Pending.
- [ ] **Phase 7: Security and Production Readiness Review** — Pending.
- [ ] **Phase 8: Automated Regression Testing & Release Readiness** — Pending.

## 3. Next Task
Execute Phase 3: Implement a Trustworthy Routing Simulator. Replace the throwing live simulation in `apiService.ts` and the naive regex with real rule matching derived from `routingService.ts` and `remote/control_plane.py:simulateInstalledRoute`.
