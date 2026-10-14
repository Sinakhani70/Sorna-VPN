# Windows → Ubuntu provisioning contract

Preserve the visual composition of the React panel. Replace installer simulation with a narrow Electron IPC bridge. The browser preview cannot execute SSH or installation. Credentials remain in memory; SSH host keys require native confirmation on first connection and must match afterwards. Installation only starts from the review action, never from example defaults or application startup.

Targets: Ubuntu 22.04/24.04, amd64/arm64, root or passwordless sudo. Real package updates, conservative upgrade (no distribution upgrade/reboot), DNS, cryptographic keys, selected protocol services, firewall rules and service checks. No arbitrary renderer shell commands. Real task events and failures replace timers and canned success logs.

Official sources checked 2026-10-04:

- https://www.electronjs.org/docs/latest/tutorial/security
- https://www.electronjs.org/docs/latest/tutorial/context-isolation
- https://github.com/mscdex/ssh2
- https://www.electron.build/docs/nsis/
- https://xtls.github.io/en/document/install.html
- https://github.com/XTLS/Xray-core/releases/tag/v26.3.27
- https://xtls.github.io/en/config/transports/reality.html
- https://www.wireguard.com/quickstart/
- https://www.wireguard.com/install/
- https://ubuntu.com/server/docs/how-to/security/openssh-server/
- https://ubuntu.com/server/docs/how-to/software/automatic-updates/
- https://www.freedesktop.org/software/systemd/man/latest/resolved.conf.html
- https://www.stunnel.org/howto.html
- https://certbot.eff.org/instructions?ws=other&os=pip
- https://github.com/AdguardTeam/dnsproxy/tree/v0.86.0

Versions and asset SHA256 digests were confirmed with the repositories' official GitHub release API, rather than relying on the apparent date in a search result. WebSocket and Trojan are retained for compatibility with the supplied panel. Xray 26.3.27 warns that these transports are deprecated; a future XHTTP migration requires an explicit protocol/UI contract update.

Production readiness requires an actual disposable Ubuntu server test and an installed Windows application test. Compiled code, mocks and generated plans are insufficient. All unsupported panel capabilities must fail explicitly or remain identified as incomplete; never report their installation as successful.

Certificate renewal reference: https://eff-certbot.readthedocs.io/en/stable/using.html#renewing-certificates

Managed SSH account locking reference: https://man7.org/linux/man-pages/man8/usermod.8.html (--lock alone locks the password; account expiry is also required; an empty expiry date clears the account expiry).
Race-resistant SSH session termination uses Python 3.10+ Linux pidfd APIs: https://docs.python.org/3.10/library/os.html#os.pidfd_open and https://docs.python.org/3.10/library/signal.html#signal.pidfd_send_signal

Installed route simulation uses the official RoutingService/TestRoute API, not frontend domain/IP heuristics. Schema pinned to the installed core version: https://github.com/XTLS/Xray-core/blob/v26.3.27/app/router/command/command.proto and network enum https://github.com/XTLS/Xray-core/blob/v26.3.27/common/net/network.proto . Simplified loopback API configuration: https://xtls.github.io/en/config/api.html . The response identifies the chosen outbound; this version does not provide a matched-rule ID, latency or evaluation trace. These unavailable fields must not be presented as measured results.
