# Sorna VPN — Production Readiness & Audit Report

## 1. Executive Summary
- **Current State**: Advanced multi-tier implementation with real Linux kernel, Xray, WireGuard, and OpenSSH control planes.
- **Identified Gaps to Close**:
  1. `HelpCenterScreen.tsx`: Fake timer-based diagnostics with fabricated ACKs must be replaced with real, bounded network diagnostics.
  2. `RoutesScreen.tsx` / `apiService.ts`: Live route simulator currently throws "not implemented" while preview uses regex approximations. Needs a trustworthy simulator backed by real rule evaluation.
  3. Quota pooling across multi-node clusters needs deterministic shared accounting or explicit boundary specification.
  4. Device and concurrent session limits must have clear protocol-specific enforcement semantics.
  5. UI/Preview mocks must be clearly delineated so offline preview is never confused with live server telemetry.

## 2. Capability Matrix

| Component | Status | Backend Integration | Notes |
|---|---|---|---|
| SSH Provisioner & Installer | Implemented & Tested | Real Python + Shell | Deploys systemd units, validates port planning |
| Admin Authentication (Web & Desktop) | Implemented & Tested | Real PBKDF2 + Sessions | Tested with rate limits and cookie expiry |
| Client Lifecycle (CRUD) | Implemented & Tested | Real Xray + Unix user + WireGuard peer | 2-phase transactional journal with rollback |
| WireGuard Controls | Implemented & Tested | Real Linux kernel (`wg`) | Dynamic MTU, port changes, key rotation |
| Dedicated SSH & Stunnel | Implemented & Tested | Real OpenSSH + Stunnel | PID-based session termination, Stunnel TLS |
| Country Routing | Implemented & Tested | Real GeoIP/GeoSite in Xray | Validated with `/usr/local/bin/xray -test` |
| Routing Rules & Balancers | Implemented & Tested | Real Xray field rules & balancers | Multi-outbound and observatory ping testing |
| Global DNS & DoH/DoT | Implemented & Tested | Real systemd-resolved & dnsproxy | Tested via `resolvectl query` |
| SSL/TLS Certificates | Implemented & Tested | Real Certbot & sslip.io | Free domain Mode B and custom domain Mode A |
| Traffic Analytics | Implemented (Live) / Mock (Preview) | Real Xray/WireGuard metrics | Real in live mode; offline preview uses random walk |
| Help Center Diagnostics | **Mock / Fake (Needs Fix)** | Hardcoded `setTimeout` logs | **Phase 2 target** |
| Route Simulator | **Mock / Incomplete (Needs Fix)**| Throws on live; regex on preview | **Phase 3 target** |
| Multi-Node Quota Pooling | **Partial (Needs Fix)** | Single-node accounting authoritative | **Phase 4 target** |
| Device / Session Enforcement | **Partial (Needs Fix)** | Session limit only for SSH; Xray unverified | **Phase 5 target** |

## 3. Remediation Roadmap
- **Phase 2**: Replace HelpCenter fake diagnostics with real backend diagnostic tests.
- **Phase 3**: Implement server-backed and transparent rule-engine simulation for Routing.
- **Phase 4**: Implement reliable shared quota verification for multi-node deployments.
- **Phase 5**: Enforce device limits and concurrent session bounds.
- **Phase 6**: Harden client lifecycle and tunnel orchestrator recovery.
- **Phase 7**: Comprehensive security review and verification.
- **Phase 8**: Automated regression suite execution and production sign-off.
