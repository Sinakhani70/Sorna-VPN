# AGENTS.md — Sorna VPN Persistent Engineering & Safety Rules

## 1. Safety & Operational Constraints
- **Preserve Existing Architecture**: Sorna VPN is a multi-tier solution: Electron desktop shell (`desktop/`), React/Vite/Tailwind frontend (`src/`), and Ubuntu server Python control plane (`remote/`).
- **No Secret Leaks**: Never stage or commit passwords, private keys, access tokens, SSH credentials, or environment secrets.
- **IPC Trust Boundaries**: Maintain context isolation, sandboxing, and strict message verification in `desktop/preload.cjs` and `desktop/main.cjs`.
- **Honest Telemetry & Diagnostics**: Never fabricate mock latency, ACKs, or simulated diagnostic success logs. If an action or telemetry is unobserved or offline-only, mark it transparently as simulated or unavailable.
- **Transactional Server Operations**: All mutating server operations must use two-phase locks, recovery journals, and atomic rollbacks (as established in `remote/control_plane.py` and `desktop/client-journal.cjs`).
- **Do Not Modify Remote Production Machines**: Real server provisioning or mutation requires disposable lab environments or explicit confirmation.

## 2. Test & Verification Baselines
- **Node Test Suite**: `npm test` (`node --test tests/*.test.cjs`) — baseline 154 passing tests.
- **TypeScript Typecheck**: `npm run lint` (`tsc --noEmit`) — baseline 0 errors.
- **Python Test Suite**: `python -m unittest discover -s tests -p "test_*.py"` — baseline 573 passing, 1 skipped (run on Linux/WSL Ubuntu; Windows skips POSIX locking).
- **Frontend Build**: `npm run build` (`vite build`).

## 3. Engineering Workflows
- Make changes in bounded, incremental phases.
- Add regression tests for every bug or fake behavior eliminated.
- Update `PROJECT_STATUS.md` at each phase boundary.

## 4. Autonomous Execution & Permission Policy
- **Minimize Prompts**: Work autonomously within permissions granted by Antigravity; avoid redundant conversational prompts for operations already permitted.
- **Trusted Workspace Operations**: Read, edit, and inspect workspace files directly.
- **Group Safe Commands**: Run non-destructive local checks and test scripts using batched/grouped commands instead of multiple tiny invocations.
- **Privilege Transparency**: Inspect commands before execution and explain any command requiring elevated privileges.
- **Respect Denials**: Never re-request permission for an operation the user has denied.
- **Maintain Security Controls**: Never attempt to bypass Antigravity security controls or system security.
- **Explicit Approval Gates**: Request approval only when genuinely sensitive, destructive, privileged, or targeting real remote production machines.
- **Pre-Change Verification**: Always verify the project backup and Git baseline prior to mutating files.
- **Continuous Execution**: Continue through approved tasks to completion rather than stopping after every small step.
