# Ubuntu readiness — 2026-10-05

The Windows installer now contains real SSH provisioning for Ubuntu 22.04 and 24.04. The original CSS and visual structure were retained; installer behavior and misleading prototype messages were corrected.

Latest source checks: 18 Node tests, 120 Python tests, TypeScript and native JavaScript syntax checks passed. Build and official Xray configuration checks passed earlier; the Windows package has not been rebuilt for the latest cluster/tunnel source. Silent NSIS installation and installed-app startup passed on an earlier package. The Windows installer is unsigned. The interactive wizard and an actual Ubuntu deployment have not been tested.

See docs/IMPLEMENTATION-STATUS.md for implemented features, unsupported panel functions and deployment limits. Multi-location/reverse tunnels, complete advanced panel integration and traffic/device quotas remain incomplete. This is an experimental release, not a verified production installation.
