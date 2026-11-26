/**
 * Sorna VPN - Core TypeScript Domain Models & Interface Definitions
 * 
 * NOTE: These models represent the planned frontend domain contracts
 * for integration with the Sorna VPN backend control plane.
 */

export * from './xray';
export * from './wireguardAndSsh';
export * from './routing';
export * from './managedDomain';

export type AppExperience = 'installer' | 'windows-app' | 'web-admin';

export type Language = 'en' | 'fa';

export type SystemMode = 'simple' | 'advanced';

export type HealthStatus = 'healthy' | 'warning' | 'degraded' | 'offline' | 'error';

export type ServerRole = 'MAIN' | 'MULTI-LOCATION' | 'ENTRY' | 'EXIT' | 'STANDALONE' | 'BOTH';

export type AuthMethod = 'password' | 'private_key';

export interface SSHCredentials {
  username: string;
  authMethod: AuthMethod;
  password?: string;
  privateKey?: string;
  port: number;
}

export interface ServerNode {
  kernelVersion?:string;
  inboundListeners?:Array<{protocol:string;port:number;transport:string;listening:boolean}>;
  latencyAvailable?:boolean;
  activeClientsAvailable?:boolean;
  serviceHealth?:Record<string,boolean>;
  id: string;
  name: string;
  country: string;
  countryCode: string;
  city: string;
  ip: string;
  domain?: string;
  role: ServerRole;
  ssh: SSHCredentials;
  status: HealthStatus;
  latencyMs: number;
  uptime: string;
  cpuUsage: number;
  cpuMetricsAvailable?: boolean;
  ramUsage: number;
  diskUsage: number;
  networkRxMbps: number;
  networkMetricsAvailable?: boolean;
  networkTxMbps: number;
  activeClients: number;
  protocolsCount: number;
  isExitEligible: boolean;
  version: string;
  lastSeen: string;
}

export type ClientStatus = 
  | 'ACTIVE' 
  | 'NOT ACTIVATED' 
  | 'ONLINE' 
  | 'OFFLINE' 
  | 'EXPIRED' 
  | 'QUOTA EXCEEDED' 
  | 'DEVICE LIMIT' 
  | 'DISABLED' 
  | 'SUSPENDED';

export interface ClientDevice {
  id: string;
  name: string;
  platform: 'windows' | 'android' | 'ios' | 'macos' | 'linux';
  ip: string;
  lastActive: string;
}

export interface ClientSession {
  id: string;
  startedAt: string;
  ip: string;
  protocol: string;
  serverNode: string;
  duration: string;
}

export interface VPNClient {
  serverIp?:string;
  clientRevision?:string;
  lastOperationId?:string;
  clusterSyncStatus?:'synchronized'|'diverged';
  nodeProfiles?:Array<VPNClient & {serverId:string;serverIp:string}>;
  inboundLinks?:Array<{tag:string;name:string;protocol:string;uri:string;serverId?:string}>;
  wireguardConfig?:string;
  sshPort?:number;
  sshTransport?:'tcp'|'tls';
  sshSni?:string;
  id: string;
  name: string;
  email?: string;
  status: ClientStatus;
  uuid: string;
  assignedServerIds: string[];
  protocols: string[];
  trafficUsedGb: number;
  trafficUsedBytes?: string;
  trafficMetricsAvailable?: boolean;
  trafficMeasuredAt?: string;
  trafficTrackingStartedAt?: string;
  trafficLimitGb: number; // 0 = unlimited
  expiresAt: string; // ISO string
  createdAt: string;
  onlineNow: boolean;
  activeDevicesCount: number;
  maxDevices: number;
  maxSessions: number;
  currentSessions: ClientSession[];
  devices: ClientDevice[];
  subscriptionUrl: string;
  profileBundleUrl?: string;
  wgRotateKeys?:boolean;
  notes?: string;
  inboundTags?: string[];
  trojanPassword?: string;
  ssPassword?: string;
  sshUsername?: string;
  sshPassword?: string;
  sshInboundTag?: string;
  wgPublicKey?: string;
  wgPrivateKey?: string;
  wgPresharedKey?: string;
  wgAllowedIps?: string;
  wgInboundTag?: string;
  wgTunnelId?: string;
  wgTunnelHost?: string;
  wgRouteActive?: boolean;
  wireguardRouteError?: string;
}

export interface ProtocolDefinition {
  id: string;
  category: 'xray' | 'other' | 'experimental';
  name: string;
  code: string;
  description: string;
  defaultPort: number;
  transport: string;
  security: string;
  enabled: boolean;
  requirements: string[];
  capabilities: string[];
  connectedClients?: number;
  rawConfigTemplate?: string;
}

export interface TunnelNode {
  ports?: Record<string, number>;
  targetPorts?: Record<string, number>;
  protocolTypes?: Record<string, 'vless' | 'trojan' | 'vmess' | 'shadowsocks'>;
  serviceHealth?: {entry:boolean;exit:boolean};
  metricsAvailable?: boolean;
  id: string;
  name: string;
  type: 'standard' | 'reverse';
  status: HealthStatus;
  entryServerId: string;
  exitServerId: string;
  entryServerName: string;
  exitServerName: string;
  exitServerIds?: string[];
  exitServerNames?: string[];
  multiExitStrategy?: 'round-robin' | 'failover' | 'least-ping';
  latencyMs: number;
  jitterMs: number;
  packetLossPercent: number;
  rxThroughputMbps: number;
  txThroughputMbps: number;
  uptime: string;
  lastHandshake: string;
  reconnectState: 'connected' | 'reconnecting' | 'idle' | 'failed';
  failoverActive: boolean;
}

export interface CountryRoutingProfile {
  canConfigure?: boolean;
  unavailableReason?: string;
  id: string;
  countryName: string;
  countryCode: string;
  mode: 'direct' | 'vpn' | 'tunnel' | 'block';
  cidrCount: number;
  domainCount: number;
  dnsMode: 'remote' | 'local' | 'split';
  datasetSource: string;
  datasetVersion: string;
  lastUpdated: string;
  health: HealthStatus;
  customOverridesCount: number;
}

export type CertificateType = 'user_domain' | 'managed_free_domain' | 'reality_camouflage';
export type DnsValidationStatus = 'verified' | 'pending' | 'failed' | 'propagating';

export interface SSLCertificate {
  id: string;
  domain: string;
  type?: CertificateType;
  provider: 'Let\'s Encrypt' | 'ZeroSSL' | 'Self-Signed' | 'Custom' | 'Sorna Managed ACME';
  status: 'Healthy' | 'Expiring' | 'Renewal Failed' | 'Invalid' | 'Missing' | 'Issuing';
  dnsStatus?: DnsValidationStatus;
  issuedAt: string;
  expiresAt: string;
  daysRemaining: number;
  renewalState: 'automatic' | 'manual' | 'pending' | 'failed';
  serverId: string;
  serverName: string;
  serverIp?: string;
  usedByProtocols: string[];
  autoRenew: boolean;
  lastRenewal?: string;
  nextRenewal?: string;
  isManagedFreeDomain?: boolean;
  managedHostname?: string;
  acmeEmail?: string;
  keyType?: 'RSA-2048' | 'ECC-P256' | 'ECC-P384';
}

export type DnsPresetId = 'system' | 'google' | 'cloudflare' | 'nextdns' | 'adguard' | 'custom';

export interface GlobalDnsSettings {
  preset: DnsPresetId;
  primaryDns: string;
  secondaryDns: string;
  customServers: string[];
  enableDoh: boolean;
  dohUrl?: string;
  enableDot: boolean;
  dotServer?: string;
  status: 'active' | 'resolving' | 'degraded' | 'untested';
  lastTestedLatencyMs?: number;
}

export interface PanelAccessSettings {
  username: string;
  port: number;
  httpsEnabled: boolean;
  sslCertificateId?: string;
  sessionTimeoutMinutes: number;
}

export interface SystemLogEntry {
  id: string;
  timestamp: string;
  severity: 'info' | 'warn' | 'error' | 'audit' | 'debug';
  category: 'system' | 'protocol' | 'audit' | 'network' | 'security';
  source: string;
  target?: string;
  message: string;
  result: 'success' | 'failed' | 'warning' | 'pending';
  rawPayload?: string;
}

export interface TrafficMetricPoint {
  time: string;
  rxMbps: number;
  txMbps: number;
}

export interface InstallationDraft {
  preferredRealityPort?:number;
  // Step 2: Main Server
  mainServer: {
    name: string;
    ip: string;
    domain: string;
    provider?: 'sslip.io' | 'nip.io' | 'traefik.me' | 'a-i.sh';
    sshUsername: string;
    authMethod: AuthMethod;
    sshPassword?: string;
    privateKey?: string;
    sshPort: number;
    connectionTested: boolean;
    testStatus: 'idle' | 'testing' | 'connected' | 'auth_failed' | 'timeout' | 'unreachable' | 'permission_denied';
  };
  // Step 3: Multi-Location
  multiLocationEnabled: boolean;
  additionalServers: Array<{
    id: string;
    name: string;
    location: string;
    countryCode: string;
    ip: string;
    sshUsername: string;
    authMethod: AuthMethod;
    sshPassword?: string;
    privateKey?: string;
    sshPort: number;
    testStatus: 'idle' | 'testing' | 'connected' | 'auth_failed' | 'timeout' | 'unreachable';
  }>;
  // Step 4: Tunnel Server
  tunnelEnabled: boolean;
  tunnelServer: {
    name: string;
    ip: string;
    sshUsername: string;
    authMethod: AuthMethod;
    sshPassword?: string;
    privateKey?: string;
    sshPort: number;
    tunnelType: 'standard' | 'reverse';
    exitServerId: string;
    testStatus: 'idle' | 'testing' | 'connected' | 'auth_failed' | 'timeout' | 'unreachable';
  };
  // Step 5: Protocols
  selectedProtocolIds: string[];
  // Step 6: Web Panel
  webPanel: {
    username: string;
    password: string;
    confirmPassword: string;
    port: number;
    enableTls: boolean;
    domain: string;
  };
}

export interface InstallationTask {
  id: string;
  title: string;
  serverTarget: string;
  status: 'waiting' | 'running' | 'completed' | 'warning' | 'failed' | 'blocked';
  progressPercent: number;
  logLines?: string[];
  duration?: string;
}

export interface DiagnosticItem {
  id: string;
  name: string;
  target: string;
  status: 'pass' | 'fail' | 'unavailable' | 'pending';
  latencyMs?: number;
  explanation: string;
  detail?: string;
}

export interface DiagnosticReport {
  timestamp: number;
  overallStatus: 'pass' | 'fail' | 'partial' | 'unavailable';
  items: DiagnosticItem[];
  logs: string[];
}

