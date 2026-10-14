# Sorna VPN — Architecture & Component Boundaries

## 1. System Overview
Sorna VPN is a hybrid self-hosted VPN management and orchestration platform composed of three primary layers:
1. **Frontend UI (`src/`)**: Built on React 19, TypeScript, Tailwind CSS, and Vite. Implements 3 distinct experiences: 9-step Provisioning Wizard, 13-module Windows Manager, and 15-screen Web Administration Panel.
2. **Desktop Shell (`desktop/`)**: Electron main process (`main.cjs`) and secure context preload (`preload.cjs`). Handles SSH transport to Ubuntu servers, local known-hosts validation, atomic multi-node cluster registries, certificate renewals, and privileged IPC.
3. **Remote Control Plane (`remote/control_plane.py`)**: Python service residing on Ubuntu servers in `/etc/sorna`. Direct supervisor for Xray-core, Linux kernel WireGuard, OpenSSH daemon (`sorna-sshd`), Stunnel TLS (`sorna-stunnel`), GOST reverse tunnels, and ACME SSL certificates.

## 2. Component Boundaries & Data Flow

```
+-------------------------------------------------------------+
|                      React Frontend                         |
|      (Wizard / Windows Manager / Web Administration)        |
+------------------------------+------------------------------+
                               |
            [liveRpc / desktopBridge / webRpc]
                               |
             +-----------------+-----------------+
             |                                   |
             v                                   v
+------------------------+          +-------------------------+
| Electron Main (IPC)    |          | Web Server (/api/rpc)   |
| (desktop/main.cjs)     |          | (remote/control_plane)  |
+-----------+------------+          +------------+------------+
            |                                    |
     [SSH transport]                     [HTTP loopback]
            |                                    |
            +-----------------+------------------+
                              |
                              v
             +----------------------------------+
             | Python Control Plane Daemon      |
             | (/usr/local/lib/sorna/control_plane)|
             +----------------+-----------------+
                              |
       +----------------------+----------------------+
       |                      |                      |
       v                      v                      v
+--------------+      +---------------+      +---------------+
|  Xray-core   |      | WireGuard WG0 |      |  OpenSSH /    |
| (VLESS/Trojan|      | (Kernel dkms) |      |  Stunnel TLS  |
| /Shadowsocks)|      +---------------+      +---------------+
+--------------+
```

## 3. Communication Contracts
- **IPC Interface (`desktop/preload.cjs`)**: Exposes sanitized `window.sornaDesktop` containing `rpc`, `testSSH`, `freeDomain`, `plan`, `install`, `status`, `login`, `logout`.
- **Control Plane RPC (`remote/control_plane.py`)**: Authenticated JSON-RPC dispatch via stdin or `/api/rpc`.
- **Two-Phase Journals (`desktop/client-journal.cjs` & `remote/control_plane.py`)**: Guarantees zero orphaned state across distributed cluster nodes when an operation fails.
