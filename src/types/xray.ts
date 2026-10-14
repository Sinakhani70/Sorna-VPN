/**
 * Sorna VPN - Advanced Xray Inbound Architecture & Domain Models
 * 
 * Capability-driven models mirroring the Xray core schema and
 * MHSanaei / 3x-ui workflow while respecting Sorna's centralized
 * policy engine, server inventory, and safety workflows.
 */

export type XrayProtocolType = 
  | 'vless' 
  | 'vmess' 
  | 'trojan' 
  | 'shadowsocks' 
  | 'socks' 
  | 'http' 
  | 'dokodemo-door';

export type XrayTransportType = 
  | 'tcp' 
  | 'ws' 
  | 'grpc' 
  | 'httpupgrade' 
  | 'xhttp' 
  | 'mkcp';

export type XraySecurityType = 'none' | 'tls' | 'reality';

export type XrayInboundSource = 'builtin' | 'custom' | 'imported' | 'template';

export type XrayInboundHealthStatus = 
  | 'healthy' 
  | 'warning' 
  | 'disabled' 
  | 'invalid' 
  | 'pending-apply' 
  | 'failed' 
  | 'unknown';

export interface XrayClient {
  id: string;
  email: string;
  // Credential: UUID for VLESS/VMess; Password for Trojan/Shadowsocks/SOCKS
  uuid?: string;
  password?: string;
  flow?: '' | 'xtls-rprx-vision' | 'xtls-rprx-vision-udp443';
  alterId?: number; // Legacy VMess
  security?: 'auto' | 'aes-128-gcm' | 'chacha20-poly1305' | 'none' | 'zero';
  enable: boolean;
  expiryTime: number; // 0 = unlimited, or Unix timestamp in ms
  totalGB: number; // 0 = unlimited
  upBytes?: number;
  downBytes?: number;
  ipLimit?: number;
  deviceLimit?: number;
  subId?: string;
  notes?: string;
}

export interface XrayTcpSettings {
  headerType: 'none' | 'http';
  httpPath?: string[];
  httpHost?: string[];
  httpHeaders?: Record<string, string>;
}

export interface XrayWsSettings {
  path: string;
  host: string;
  earlyData?: boolean;
  earlyDataHeaderName?: string;
}

export interface XrayGrpcSettings {
  serviceName: string;
  authority?: string;
  multiMode?: boolean;
}

export interface XrayHttpUpgradeSettings {
  path: string;
  host: string;
}

export interface XrayXhttpSettings {
  path: string;
  host: string;
  mode: 'auto' | 'stream-up' | 'stream-one' | 'packet-up';
  extra?: Record<string, unknown>;
}

export interface XrayMkcpSettings {
  mtu: number;
  tti: number;
  uplinkCapacity: number;
  downlinkCapacity: number;
  congestion: boolean;
  readBufferSize: number;
  writeBufferSize: number;
  headerType: 'none' | 'srtp' | 'utp' | 'wechat-video' | 'dtls' | 'wireguard';
  seed?: string;
}

export interface XrayTransportSettings {
  type: XrayTransportType;
  tcp?: XrayTcpSettings;
  ws?: XrayWsSettings;
  grpc?: XrayGrpcSettings;
  httpupgrade?: XrayHttpUpgradeSettings;
  xhttp?: XrayXhttpSettings;
  mkcp?: XrayMkcpSettings;
}

export interface XrayTLSSettings {
  serverName: string;
  certificateSource: 'acme' | 'sorna-managed' | 'custom' | 'self-signed';
  certificateId?: string; // Reference to Sorna Certificate Inventory
  alpn: string[]; // e.g. ['h2', 'http/1.1']
  minVersion: '1.2' | '1.3';
  maxVersion: '1.3';
  cipherSuites?: string;
  rejectUnknownSni: boolean;
}

export interface XrayRealitySettings {
  show: boolean;
  dest: string; // e.g. 'gateway.icloud.com:443'
  serverNames: string[]; // e.g. ['gateway.icloud.com', 'icloud.com']
  privateKey: string; // Server secret (masked by default)
  publicKey: string; // Distributable to clients
  shortIds: string[]; // e.g. ['a1b2c3d4e5f60718']
  fingerprint: 'chrome' | 'firefox' | 'safari' | 'ios' | 'android' | 'edge' | '360' | 'qq' | 'random' | 'randomized';
  spiderX?: string;
}

export interface XraySniffingSettings {
  enabled: boolean;
  destOverride: Array<'http' | 'tls' | 'quic' | 'fakedns' | 'fakedns+others'>;
  metadataOnly: boolean;
  routeOnly: boolean;
}

export interface XrayFallback {
  id: string;
  name?: string;
  alpn?: string;
  path?: string;
  dest: string; // Port number or IP:Port
  xver: 0 | 1 | 2;
}

export interface XrayInboundLimits {
  trafficLimitGB: number; // 0 = unlimited
  trafficUsedGB: number;
  expiresAt: string | null; // ISO string or null
  resetSchedule: 'never' | 'hourly' | 'daily' | 'weekly' | 'monthly';
  policySource: 'inbound-default' | 'sorna-client-policy-override' | 'unavailable';
}

export interface XraySockopt {
  tcpFastOpen: boolean;
  tproxy: 'off' | 'tproxy' | 'redirect';
  mark: number;
  acceptProxyProtocol: 0 | 1 | 2;
}

export interface XrayAdvancedSettings {
  tag: string;
  listen: string; // '0.0.0.0', '127.0.0.1', or specific IP
  domainStrategy?: 'AsIs' | 'UseIP' | 'UseIPv4' | 'UseIPv6';
  sockopt: XraySockopt;
  allocate?: {
    strategy: 'always' | 'random';
    refresh: number;
    concurrency: number;
  };
  unknownFields?: Record<string, unknown>; // Preserved for round-trip JSON imports
}

export interface XrayInbound {
  id: string;
  serverId: string; // Reference to ServerNode from Sorna Inventory
  serverName?: string;
  tunnelId?: string;
  remark: string;
  enable: boolean;
  source: XrayInboundSource;
  healthStatus: XrayInboundHealthStatus;
  healthMessage?: string;
  
  // General & Port
  listen: string;
  port: number;
  tag: string;
  
  // Protocol & Core Settings
  protocol: XrayProtocolType;
  
  // Protocol specific properties
  // VLESS
  decryption?: 'none';
  // Shadowsocks
  ssCipher?: string;
  ssPassword?: string;
  ssNetwork?: 'tcp,udp' | 'tcp' | 'udp';
  // SOCKS / HTTP
  socksAuthMode?: 'noauth' | 'password';
  socksUsername?: string;
  socksPassword?: string;
  httpAccounts?: Array<{ user: string; pass: string }>;
  // Dokodemo
  dokodemoAddress?: string;
  dokodemoPort?: number;
  dokodemoNetwork?: 'tcp,udp' | 'tcp' | 'udp';
  dokodemoTimeout?: number;
  dokodemoFollowRedirect?: boolean;
  
  // Clients (Multi-user where supported)
  clients: XrayClient[];
  
  // Transport
  streamSettings: {
    network: XrayTransportType;
    security: XraySecurityType;
    tcpSettings?: XrayTcpSettings;
    wsSettings?: XrayWsSettings;
    grpcSettings?: XrayGrpcSettings;
    httpupgradeSettings?: XrayHttpUpgradeSettings;
    xhttpSettings?: XrayXhttpSettings;
    mkcpSettings?: XrayMkcpSettings;
    tlsSettings?: XrayTLSSettings;
    realitySettings?: XrayRealitySettings;
    sockopt?: XraySockopt;
  };
  
  // Sniffing
  sniffing: XraySniffingSettings;
  
  // Fallbacks
  fallbacks: XrayFallback[];
  
  // Traffic & Limits
  limits: XrayInboundLimits;
  
  // Advanced
  advanced: XrayAdvancedSettings;
  
  // Metadata
  createdAt: string;
  updatedAt: string;
  hasPendingChanges?: boolean;
}

export interface XrayCapabilityProfile {
  version: string;
  name: string;
  supportedProtocols: XrayProtocolType[];
  supportedTransports: Record<XrayProtocolType, XrayTransportType[]>;
  supportedSecurity: Record<XrayProtocolType, XraySecurityType[]>;
  supportedFlows: Record<string, string[]>;
  ssCiphers: string[];
  realityFingerprints: string[];
  supportsXhttp: boolean;
  supportsHttpUpgrade: boolean;
  supportsMultiModeGrpc: boolean;
  supportsFallbacks: (protocol: XrayProtocolType, transport: XrayTransportType, security: XraySecurityType) => boolean;
}

export interface XrayValidationResult {
  isValid: boolean;
  errors: Array<{
    field: string;
    section: 'general' | 'protocol' | 'clients' | 'transport' | 'security' | 'sniffing' | 'fallbacks' | 'limits' | 'advanced';
    message: string;
    level: 'error' | 'warning';
  }>;
}

export interface XrayConfigDiffField {
  section: string;
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
  isSensitive?: boolean;
}

export interface XrayConfigDiff {
  inboundId: string;
  remark: string;
  changedFields: XrayConfigDiffField[];
  originalJson: string;
  newJson: string;
}

export interface XrayInboundTemplate {
  id: string;
  name: string;
  description: string;
  category: 'reality' | 'cdn' | 'grpc' | 'speed' | 'socks';
  protocol: XrayProtocolType;
  transport: XrayTransportType;
  security: XraySecurityType;
  inboundBlueprint?: Partial<XrayInbound>;
  inboundConfig?: Partial<XrayInbound>;
  isBuiltIn?: boolean;
}
