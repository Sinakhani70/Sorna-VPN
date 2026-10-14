import { ProtocolDefinition } from '../types';

export const INITIAL_PROTOCOLS: ProtocolDefinition[] = [
  {
    id: 'hysteria2', category: 'other', name: 'Hysteria 2', code: 'HYSTERIA2',
    description: 'TLS authenticated QUIC proxy with individual managed accounts.',
    defaultPort: 8444, transport: 'UDP / QUIC', security: 'TLS', enabled: true,
    requirements: ['Managed TLS domain', 'UDP port open'],
    capabilities: ['TCP and UDP proxy', 'Individual accounts'], connectedClients: 0,
    rawConfigTemplate: ''
  },
  {
    id: 'shadowsocks-2022', category: 'xray', name: 'Shadowsocks 2022', code: 'SS-2022',
    description: 'Xray multi-user Shadowsocks with persistent server keys and individual account keys.',
    defaultPort: 8388, transport: 'TCP / UDP', security: '2022-blake3-aes-128-gcm', enabled: true,
    requirements: ['Xray Core', 'TCP and UDP port open'],
    capabilities: ['Individual account keys', 'SIP002 connection links'], connectedClients: 0,
    rawConfigTemplate: ''
  },
  {
    id: 'vless-reality',
    category: 'xray',
    name: 'VLESS REALITY',
    code: 'VLESS-REALITY',
    description: 'Next-gen censorship circumvention. Emulates valid TLS handshakes with popular target domains without requiring a server certificate.',
    defaultPort: 443,
    transport: 'TCP',
    security: 'REALITY (Vision flow)',
    enabled: true,
    requirements: ['Port 443 available', 'Clean SNI domain target', 'Xray Core v1.8.0+'],
    capabilities: ['Zero-Certificate Setup', 'Full anti-probing defense', 'High throughput', 'UDP support'],
    connectedClients: 14,
    rawConfigTemplate: `{
  "tag": "vless-reality-in",
  "port": 443,
  "protocol": "vless",
  "settings": {
    "clients": [],
    "decryption": "none"
  },
  "streamSettings": {
    "network": "tcp",
    "security": "reality",
    "realitySettings": {
      "show": false,
      "dest": "yahoo.com:443",
      "xver": 0,
      "serverNames": ["yahoo.com", "www.yahoo.com"],
      "privateKey": "SAMPLE_PRIVATE_KEY_MOCK",
      "shortIds": ["0123456789abcdef"]
    }
  }
}`
  },
  {
    id: 'vless-ws-tls',
    category: 'xray',
    name: 'VLESS WebSocket + TLS',
    code: 'VLESS-WS-TLS',
    description: 'WebSocket transport behind reverse proxy (Nginx/Caddy) with genuine TLS certificate. Compatible with CDNs like Cloudflare.',
    defaultPort: 8443,
    transport: 'WebSocket (WS)',
    security: 'TLS 1.3',
    enabled: true,
    requirements: ['Valid Domain Name', 'Issued SSL Certificate', 'WebSocket reverse proxy'],
    capabilities: ['CDN-friendly', 'Multiplexing support', 'Standard HTTPS masquerade'],
    connectedClients: 8,
    rawConfigTemplate: `{
  "tag": "vless-ws-in",
  "port": 8443,
  "protocol": "vless",
  "settings": { "clients": [], "decryption": "none" },
  "streamSettings": {
    "network": "ws",
    "security": "tls",
    "wsSettings": { "path": "/vpn-entry" }
  }
}`
  },
  {
    id: 'trojan-tls',
    category: 'xray',
    name: 'Trojan TLS',
    code: 'TROJAN-TLS',
    description: 'Imitates standard HTTPS traffic. Unauthenticated traffic is forwarded directly to a decoy website to fool DPI firewalls.',
    defaultPort: 2053,
    transport: 'TCP',
    security: 'TLS / Decoy Fallback',
    enabled: true,
    requirements: ['Domain name', 'Decoy website or static HTML', 'Port mapping'],
    capabilities: ['Decoy fallback', 'DPI evasion', 'Strict authentication'],
    connectedClients: 5,
    rawConfigTemplate: `{
  "tag": "trojan-in",
  "port": 2053,
  "protocol": "trojan",
  "settings": { "clients": [], "fallbacks": [{ "dest": 80 }] },
  "streamSettings": { "network": "tcp", "security": "tls" }
}`
  },
  {
    id: 'wireguard',
    category: 'other',
    name: 'WireGuard',
    code: 'WIREGUARD',
    description: 'Extremely fast, modern cryptographic tunnel implemented directly at kernel network layer. Ideal for clean low-interference connections.',
    defaultPort: 51820,
    transport: 'UDP',
    security: 'ChaCha20-Poly1305 / Curve25519',
    enabled: true,
    requirements: ['Kernel WireGuard module or boringtun', 'UDP port open'],
    capabilities: ['Sub-millisecond connection', 'Native OS integration', 'Battery efficient on mobile'],
    connectedClients: 6,
    rawConfigTemplate: `[Interface]
Address = 10.0.0.1/24
ListenPort = 51820
PrivateKey = SAMPLE_WG_PRIVATE_KEY
SaveConfig = false`
  },
  {
    id: 'ssh-direct',
    category: 'other',
    name: 'SSH',
    code: 'SSH',
    description: 'Encrypted tunnel over Dropbear SSH with BadVPN UDPGW gateway (port 7300) for full TCP/UDP gaming and VOIP forwarding.',
    defaultPort: 2222,
    transport: 'Dropbear',
    security: 'Direct',
    enabled: true,
    requirements: ['Dedicated SSH port 2222', 'BadVPN UDPGW port 7300', 'Password / Key auth'],
    capabilities: ['Dropbear SSH Daemon', 'BadVPN UDPGW (:7300)', 'Universal client support', 'Zero client overhead'],
    connectedClients: 3,
    rawConfigTemplate: `# Dropbear SSH Daemon & BadVPN Configuration
DROPBEAR_PORT=2222
DROPBEAR_EXTRA_ARGS="-W 65535"
BADVPN_PORT=7300
BADVPN_COMMAND="badvpn-udpgw --listen-addr 127.0.0.1:7300 --max-connections 512"`
  },
  {
    id: 'ssh-tls',
    category: 'other',
    name: 'SSH over TLS (Stunnel)',
    code: 'SSH-TLS',
    description: 'SSH protocol encapsulated inside an outer SSL/TLS tunnel wrapper to prevent SSH handshake fingerprinting by active firewalls.',
    defaultPort: 4443,
    transport: 'TLS wrapped TCP',
    security: 'Double Layer (TLS + SSH2)',
    enabled: true,
    requirements: ['Stunnel / Gost wrapper', 'TLS Certificate'],
    capabilities: ['Anti-SSH-Fingerprinting', 'Bypasses basic deep packet inspections'],
    connectedClients: 2,
    rawConfigTemplate: `[ssh-tls-service]
accept = 4443
connect = 127.0.0.1:2222
cert = /etc/ssl/certs/sorna.crt
key = /etc/ssl/private/sorna.key`
  }
];
