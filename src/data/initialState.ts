import { 
  ServerNode, 
  VPNClient, 
  TunnelNode, 
  RoutingRule, 
  SSLCertificate, 
  SystemLogEntry, 
  InstallationDraft, 
  InstallationTask,
  GlobalDnsSettings,
  PanelAccessSettings
} from '../types';

export const INITIAL_SERVERS: ServerNode[] = [
  {
    id: 'srv-de-01',
    name: 'DE-Frankfurt-Main',
    country: 'Germany',
    countryCode: 'DE',
    city: 'Frankfurt',
    ip: '185.194.218.42',
    domain: 'de.sorna-infra.net',
    role: 'MAIN',
    ssh: {
      username: 'root',
      authMethod: 'password',
      port: 22
    },
    status: 'healthy',
    latencyMs: 24,
    uptime: '42d 16h 12m',
    cpuUsage: 28,
    ramUsage: 45,
    diskUsage: 32,
    networkRxMbps: 18.4,
    networkTxMbps: 64.2,
    activeClients: 19,
    protocolsCount: 6,
    isExitEligible: true,
    version: 'v2.4.1 (Linux 6.8)',
    lastSeen: 'Just now'
  },
  {
    id: 'srv-us-02',
    name: 'US-Virginia-Exit',
    country: 'United States',
    countryCode: 'US',
    city: 'Ashburn',
    ip: '198.51.100.89',
    domain: 'us.sorna-infra.net',
    role: 'EXIT',
    ssh: {
      username: 'admin',
      authMethod: 'private_key',
      port: 2202
    },
    status: 'healthy',
    latencyMs: 82,
    uptime: '18d 04h 50m',
    cpuUsage: 19,
    ramUsage: 38,
    diskUsage: 24,
    networkRxMbps: 9.8,
    networkTxMbps: 31.5,
    activeClients: 11,
    protocolsCount: 4,
    isExitEligible: true,
    version: 'v2.4.1 (Linux 6.8)',
    lastSeen: '1m ago'
  },
  {
    id: 'srv-sg-03',
    name: 'SG-Singapore-Cluster',
    country: 'Singapore',
    countryCode: 'SG',
    city: 'Jurong',
    ip: '203.0.113.14',
    domain: 'sg.sorna-infra.net',
    role: 'MULTI-LOCATION',
    ssh: {
      username: 'root',
      authMethod: 'password',
      port: 22
    },
    status: 'healthy',
    latencyMs: 145,
    uptime: '9d 12h 05m',
    cpuUsage: 12,
    ramUsage: 29,
    diskUsage: 18,
    networkRxMbps: 4.2,
    networkTxMbps: 15.1,
    activeClients: 6,
    protocolsCount: 5,
    isExitEligible: true,
    version: 'v2.4.0 (Linux 6.8)',
    lastSeen: 'Just now'
  },
  {
    id: 'srv-ir-relay',
    name: 'IR-Tehran-Relay',
    country: 'Iran',
    countryCode: 'IR',
    city: 'Tehran',
    ip: '91.92.241.102',
    domain: 'relay.sorna-infra.net',
    role: 'ENTRY',
    ssh: {
      username: 'sorna_agent',
      authMethod: 'private_key',
      port: 2222
    },
    status: 'warning',
    latencyMs: 18,
    uptime: '3d 08h 12m',
    cpuUsage: 64,
    ramUsage: 71,
    diskUsage: 48,
    networkRxMbps: 42.1,
    networkTxMbps: 41.8,
    activeClients: 24,
    protocolsCount: 3,
    isExitEligible: false,
    version: 'v2.4.1 (Linux 6.8)',
    lastSeen: '12s ago'
  }
];

export const INITIAL_CLIENTS: VPNClient[] = [
  {
    id: 'cli-001',
    name: 'Reza Mohammadi',
    email: 'reza.m@gmail.com',
    status: 'ONLINE',
    uuid: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
    assignedServerIds: ['srv-de-01', 'srv-us-02'],
    protocols: ['VLESS-REALITY', 'WireGuard'],
    trafficUsedGb: 42.8,
    trafficLimitGb: 100,
    expiresAt: '2026-11-20T00:00:00Z',
    createdAt: '2026-08-01T12:00:00Z',
    onlineNow: true,
    activeDevicesCount: 2,
    maxDevices: 3,
    maxSessions: 3,
    currentSessions: [
      { id: 'sess-1', startedAt: '2026-09-14 07:15 UTC', ip: '5.120.44.12', protocol: 'VLESS-REALITY', serverNode: 'DE-Frankfurt-Main', duration: '2h 15m' },
      { id: 'sess-2', startedAt: '2026-09-14 08:30 UTC', ip: '5.120.44.15', protocol: 'WireGuard', serverNode: 'US-Virginia-Exit', duration: '1h 00m' }
    ],
    devices: [
      { id: 'dev-1', name: 'Windows Workstation Pro', platform: 'windows', ip: '10.0.0.12', lastActive: 'Just now' },
      { id: 'dev-2', name: 'Samsung Galaxy S24', platform: 'android', ip: '10.0.0.13', lastActive: '5m ago' }
    ],
    subscriptionUrl: 'https://de.sorna-infra.net/sub/9b1deb4d3b7d4bad',
    notes: 'Premium personal plan'
  },
  {
    id: 'cli-002',
    name: 'Sara Kaveh',
    email: 'sara.kaveh@outlook.com',
    status: 'ONLINE',
    uuid: '3f7a12bc-8e10-4c22-a9b8-15d23e410f99',
    assignedServerIds: ['srv-de-01'],
    protocols: ['VLESS-REALITY', 'TROJAN-TLS'],
    trafficUsedGb: 18.2,
    trafficLimitGb: 50,
    expiresAt: '2026-10-15T00:00:00Z',
    createdAt: '2026-08-15T10:00:00Z',
    onlineNow: true,
    activeDevicesCount: 1,
    maxDevices: 2,
    maxSessions: 2,
    currentSessions: [
      { id: 'sess-3', startedAt: '2026-09-14 06:40 UTC', ip: '2.144.18.9', protocol: 'VLESS-REALITY', serverNode: 'DE-Frankfurt-Main', duration: '2h 50m' }
    ],
    devices: [
      { id: 'dev-3', name: 'Apple MacBook Pro M3', platform: 'macos', ip: '10.0.0.18', lastActive: 'Just now' }
    ],
    subscriptionUrl: 'https://de.sorna-infra.net/sub/3f7a12bc8e104c22',
    notes: 'Design team lead'
  },
  {
    id: 'cli-003',
    name: 'Nima Rad',
    email: 'nima.rad@tech.ir',
    status: 'OFFLINE',
    uuid: '77c210ab-56ef-42d1-b582-849921ff4410',
    assignedServerIds: ['srv-sg-03', 'srv-de-01'],
    protocols: ['SSH', 'VLESS-WS-TLS'],
    trafficUsedGb: 61.4,
    trafficLimitGb: 80,
    expiresAt: '2026-12-01T00:00:00Z',
    createdAt: '2026-07-20T09:00:00Z',
    onlineNow: false,
    activeDevicesCount: 0,
    maxDevices: 4,
    maxSessions: 4,
    currentSessions: [],
    devices: [
      { id: 'dev-4', name: 'ThinkPad X1 Carbon', platform: 'linux', ip: '10.0.0.24', lastActive: '3 hours ago' }
    ],
    subscriptionUrl: 'https://de.sorna-infra.net/sub/77c210ab56ef42d1',
    notes: 'DevOps engineer',
    sshUsername: 'sorna_vip',
    sshPassword: 'P@ssw0rd99!'
  },
  {
    id: 'cli-004',
    name: 'Ali Rostami',
    email: 'ali.rostami@company.com',
    status: 'QUOTA EXCEEDED',
    uuid: 'e15bc99a-0021-4fca-b873-19942a12ff33',
    assignedServerIds: ['srv-de-01'],
    protocols: ['VLESS-REALITY'],
    trafficUsedGb: 100.0,
    trafficLimitGb: 100,
    expiresAt: '2026-09-30T00:00:00Z',
    createdAt: '2026-06-01T14:00:00Z',
    onlineNow: false,
    activeDevicesCount: 0,
    maxDevices: 2,
    maxSessions: 2,
    currentSessions: [],
    devices: [],
    subscriptionUrl: 'https://de.sorna-infra.net/sub/e15bc99a00214fca',
    notes: 'Needs quota extension'
  },
  {
    id: 'cli-005',
    name: 'Zahra Ebrahimi',
    email: 'z.ebrahimi@gmail.com',
    status: 'EXPIRED',
    uuid: 'a4b2c1d0-9988-4455-8877-665544332211',
    assignedServerIds: ['srv-us-02'],
    protocols: ['VLESS-REALITY'],
    trafficUsedGb: 28.5,
    trafficLimitGb: 50,
    expiresAt: '2026-09-01T00:00:00Z',
    createdAt: '2026-05-10T11:00:00Z',
    onlineNow: false,
    activeDevicesCount: 0,
    maxDevices: 1,
    maxSessions: 1,
    currentSessions: [],
    devices: [],
    subscriptionUrl: 'https://de.sorna-infra.net/sub/a4b2c1d099884455',
    notes: 'Pending renewal payment'
  }
];

export const INITIAL_TUNNELS: TunnelNode[] = [
  {
    id: 'tun-01',
    name: 'Tehran-to-Frankfurt-Bridge',
    type: 'reverse',
    status: 'healthy',
    entryServerId: 'srv-ir-relay',
    exitServerId: 'srv-de-01',
    entryServerName: 'IR-Tehran-Relay',
    exitServerName: 'DE-Frankfurt-Main',
    exitServerIds: ['srv-de-01'],
    exitServerNames: ['DE-Frankfurt-Main'],
    multiExitStrategy: 'round-robin',
    latencyMs: 38,
    jitterMs: 2.4,
    packetLossPercent: 0.2,
    rxThroughputMbps: 28.6,
    txThroughputMbps: 31.4,
    uptime: '14d 06h',
    lastHandshake: '8s ago',
    reconnectState: 'connected',
    failoverActive: false
  },
  {
    id: 'tun-02',
    name: 'Tehran-to-Ashburn-Direct',
    type: 'standard',
    status: 'healthy',
    entryServerId: 'srv-ir-relay',
    exitServerId: 'srv-us-02',
    entryServerName: 'IR-Tehran-Relay',
    exitServerName: 'US-Virginia-Exit',
    exitServerIds: ['srv-us-02'],
    exitServerNames: ['US-Virginia-Exit'],
    multiExitStrategy: 'round-robin',
    latencyMs: 94,
    jitterMs: 5.1,
    packetLossPercent: 0.8,
    rxThroughputMbps: 12.1,
    txThroughputMbps: 14.8,
    uptime: '6d 18h',
    lastHandshake: '14s ago',
    reconnectState: 'connected',
    failoverActive: false
  }
];

export const INITIAL_ROUTES: RoutingRule[] = [
  {
    id: 'rule-01',
    priority: 1,
    name: 'Bypass Iranian Banking & Gov CIDRs',
    source: 'All Clients',
    destination: 'geoip:ir',
    destType: 'country',
    protocol: 'Any',
    action: 'DIRECT',
    enabled: true,
    description: 'Ensures local speed and avoids banking fraud triggers'
  },
  {
    id: 'rule-02',
    priority: 2,
    name: 'Block Known Ad / Telemetry Trackers',
    source: 'All Clients',
    destination: 'geosite:category-ads-all',
    destType: 'domain',
    protocol: 'Any',
    action: 'BLOCK',
    enabled: true,
    description: 'System-wide DNS & IP adblocking filter'
  },
  {
    id: 'rule-03',
    priority: 3,
    name: 'Route Streaming via US Exit',
    source: 'All Clients',
    destination: 'geosite:netflix,spotify,disney',
    destType: 'domain',
    protocol: 'TCP/UDP',
    action: 'EXIT SERVER',
    targetServerId: 'srv-us-02',
    enabled: true,
    description: 'Optimizes content geolocation for American streaming services'
  },
  {
    id: 'rule-04',
    priority: 4,
    name: 'Default Encrypted VPN Egress',
    source: 'All Clients',
    destination: '0.0.0.0/0',
    destType: 'cidr',
    protocol: 'Any',
    action: 'VPN',
    enabled: true,
    description: 'Catch-all rule for all unrestricted foreign internet traffic'
  }
];

export const INITIAL_CERTIFICATES: SSLCertificate[] = [
  {
    id: 'cert-01',
    domain: 'vpn.myecom-store.com',
    type: 'user_domain',
    provider: "Let's Encrypt",
    status: 'Healthy',
    dnsStatus: 'verified',
    issuedAt: '2026-08-10',
    expiresAt: '2026-11-08',
    daysRemaining: 55,
    renewalState: 'automatic',
    serverId: 'srv-de-01',
    serverName: 'DE-Frankfurt-Main',
    serverIp: '185.143.232.10',
    usedByProtocols: ['VLESS-WS-TLS', 'TROJAN-TLS', 'Web Panel'],
    autoRenew: true,
    lastRenewal: '2026-08-10',
    nextRenewal: '2026-10-09',
    acmeEmail: 'admin@myecom-store.com',
    keyType: 'ECC-P256'
  },
  {
    id: 'cert-02',
    domain: 'node-us-981.sorna-tunnel.net',
    type: 'managed_free_domain',
    isManagedFreeDomain: true,
    managedHostname: 'node-us-981.sorna-tunnel.net',
    provider: "Sorna Managed ACME",
    status: 'Healthy',
    dnsStatus: 'verified',
    issuedAt: '2026-08-01',
    expiresAt: '2026-10-30',
    daysRemaining: 46,
    renewalState: 'automatic',
    serverId: 'srv-us-02',
    serverName: 'US-Virginia-Exit',
    serverIp: '198.51.100.44',
    usedByProtocols: ['TROJAN-TLS'],
    autoRenew: true,
    lastRenewal: '2026-08-01',
    nextRenewal: '2026-09-30',
    acmeEmail: 'managed-certs@sorna-infra.net',
    keyType: 'ECC-P256'
  },
  {
    id: 'cert-03',
    domain: 'relay-ir-402.sorna-tunnel.net',
    type: 'managed_free_domain',
    isManagedFreeDomain: true,
    managedHostname: 'relay-ir-402.sorna-tunnel.net',
    provider: "Sorna Managed ACME",
    status: 'Expiring',
    dnsStatus: 'verified',
    issuedAt: '2026-06-20',
    expiresAt: '2026-09-18',
    daysRemaining: 4,
    renewalState: 'pending',
    serverId: 'srv-ir-relay',
    serverName: 'IR-Tehran-Relay',
    serverIp: '185.88.152.1',
    usedByProtocols: ['SSH-TLS'],
    autoRenew: true,
    lastRenewal: '2026-06-20',
    nextRenewal: '2026-08-19',
    acmeEmail: 'managed-certs@sorna-infra.net',
    keyType: 'RSA-2048'
  }
];

export const INITIAL_GLOBAL_DNS: GlobalDnsSettings = {
  preset: 'cloudflare',
  primaryDns: '1.1.1.1',
  secondaryDns: '1.0.0.1',
  customServers: ['8.8.8.8'],
  enableDoh: false,
  dohUrl: 'https://cloudflare-dns.com/dns-query',
  enableDot: false,
  dotServer: '1dot1dot1dot1.cloudflare-dns.com:853',
  status: 'active',
  lastTestedLatencyMs: 22
};

export const INITIAL_PANEL_ACCESS: PanelAccessSettings = {
  username: 'admin',
  port: 8443,
  httpsEnabled: true,
  sslCertificateId: 'cert-01',
  sessionTimeoutMinutes: 120
};

export const INITIAL_LOGS: SystemLogEntry[] = [
  {
    id: 'log-101',
    timestamp: '2026-09-14 09:15:22',
    severity: 'info',
    category: 'system',
    source: 'systemd[1]',
    target: 'sorna-xray.service',
    message: 'Xray Core v1.8.4 initialized with 6 inbounds and 4 outbounds successfully.',
    result: 'success'
  },
  {
    id: 'log-102',
    timestamp: '2026-09-14 09:14:05',
    severity: 'audit',
    category: 'audit',
    source: 'WebAdminUI',
    target: 'cli-001 (Reza M.)',
    message: 'Admin updated traffic quota from 80 GB to 100 GB.',
    result: 'success'
  },
  {
    id: 'log-103',
    timestamp: '2026-09-14 09:11:48',
    severity: 'warn',
    category: 'network',
    source: 'tunnel-monitor',
    target: 'tun-01',
    message: 'Tehran-to-Frankfurt-Bridge jitter spike detected (18ms). Re-routed secondary UDP traffic to fallback path.',
    result: 'warning'
  },
  {
    id: 'log-104',
    timestamp: '2026-09-14 09:08:12',
    severity: 'info',
    category: 'protocol',
    source: 'xray-inbound[reality]',
    target: 'cli-002 (Sara K.)',
    message: 'Handshake completed: VLESS-REALITY cipher Vision TLS 1.3 to client ip 2.144.18.9.',
    result: 'success'
  },
  {
    id: 'log-105',
    timestamp: '2026-09-14 08:55:30',
    severity: 'error',
    category: 'security',
    source: 'sshd[4102]',
    target: 'port 22',
    message: 'Failed publickey authentication attempt for invalid user guest from 194.26.29.11.',
    result: 'failed'
  }
];

export const DEFAULT_INSTALLATION_DRAFT: InstallationDraft = {
  mainServer: {
    name: 'Germany-Frankfurt-Primary',
    ip: '185.194.218.42',
    domain: 'vpn.mydomain.com',
    sshUsername: 'root',
    authMethod: 'password',
    sshPassword: '••••••••••••',
    sshPort: 22,
    connectionTested: true,
    testStatus: 'connected'
  },
  multiLocationEnabled: true,
  additionalServers: [
    {
      id: 'add-srv-1',
      name: 'United-States-East',
      location: 'Virginia, USA',
      countryCode: 'US',
      ip: '198.51.100.89',
      sshUsername: 'root',
      authMethod: 'password',
      sshPassword: '••••••••••••',
      sshPort: 22,
      testStatus: 'connected'
    },
    {
      id: 'add-srv-2',
      name: 'Singapore-APAC',
      location: 'Jurong, Singapore',
      countryCode: 'SG',
      ip: '203.0.113.14',
      sshUsername: 'root',
      authMethod: 'password',
      sshPassword: '••••••••••••',
      sshPort: 22,
      testStatus: 'connected'
    }
  ],
  tunnelEnabled: true,
  tunnelServer: {
    name: 'Iran-Tehran-Entry-Node',
    ip: '91.92.241.102',
    sshUsername: 'sorna_tunnel',
    authMethod: 'password',
    sshPassword: '••••••••••••',
    sshPort: 22,
    tunnelType: 'reverse',
    exitServerId: 'main',
    testStatus: 'connected'
  },
  selectedProtocolIds: [
    'vless-reality',
    'vless-ws-tls',
    'trojan-tls',
    'wireguard',
    'ssh-direct',
    'ssh-tls'
  ],
  webPanel: {
    username: 'admin',
    password: 'SornaMasterKey2026!',
    confirmPassword: 'SornaMasterKey2026!',
    port: 8443,
    enableTls: true,
    domain: 'vpn.mydomain.com'
  }
};

export const INSTALLATION_TASKS: InstallationTask[] = [
  { id: 't1', title: 'Connecting to main server via SSH', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '1.2s' },
  { id: 't2', title: 'Detecting operating system & kernel architecture (Ubuntu 24.04 LTS x86_64)', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '0.8s' },
  { id: 't3', title: 'Checking system dependencies (iptables, nftables, curl, tar, jq, socat)', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '2.1s' },
  { id: 't4', title: 'Preparing Sorna Server Agent & daemon supervisor', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '3.4s' },
  { id: 't5', title: 'Preparing kernel networking (BBR congestion control + tcp_fastopen)', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '1.5s' },
  { id: 't6', title: 'Configuring Xray Core Engine (v1.8.4 runtime binaries)', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '4.2s' },
  { id: 't7', title: 'Configuring VLESS REALITY inbound & generating X25519 keypair', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '2.0s' },
  { id: 't8', title: 'Configuring VLESS WebSocket TLS & path masquerading', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '1.8s' },
  { id: 't9', title: 'Configuring Trojan TLS & fallback decoy server', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '2.4s' },
  { id: 't10', title: 'Configuring WireGuard kernel module & server keypair', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '3.1s' },
  { id: 't11', title: 'Configuring Dropbear SSH daemon (port 2222) & BadVPN UDP-GW (port 7300)', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '1.6s' },
  { id: 't12', title: 'Configuring SSH over TLS (Stunnel wrapper on port 4443)', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '2.2s' },
  { id: 't13', title: 'Provisioning Let\'s Encrypt SSL/TLS certificate via ACME', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '5.8s' },
  { id: 't14', title: 'Configuring firewall (UFW/nftables) security rules & NAT forwarding', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '1.9s' },
  { id: 't15', title: 'Applying geo-routing database (GeoSite & GeoIP datasets)', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '3.6s' },
  { id: 't16', title: 'Connecting to multi-location nodes (US-Virginia, SG-Singapore)', serverTarget: 'Cluster Nodes', status: 'completed', progressPercent: 100, duration: '4.8s' },
  { id: 't17', title: 'Establishing reverse tunnel to Entry Node (IR-Tehran-Relay)', serverTarget: 'IR-Tehran-Relay', status: 'completed', progressPercent: 100, duration: '3.9s' },
  { id: 't18', title: 'Deploying Web Administration Panel & TLS bindings (port 8443)', serverTarget: 'Germany-Frankfurt-Primary', status: 'completed', progressPercent: 100, duration: '4.1s' },
  { id: 't19', title: 'Starting all services and verifying socket bindings', serverTarget: 'All Servers', status: 'completed', progressPercent: 100, duration: '2.5s' },
  { id: 't20', title: 'Running end-to-end handshake health checks and latency verification', serverTarget: 'All Servers', status: 'completed', progressPercent: 100, duration: '2.1s' },
  { id: 't21', title: 'Final deployment validation & generating initial subscription credentials', serverTarget: 'Sorna Control Plane', status: 'completed', progressPercent: 100, duration: '1.1s' }
];
