export interface WireguardInboundListener {
  id: string;
  tag: string;
  interfaceName: string;
  protocol: 'wireguard-kernel' | 'amnezia-wg' | 'wireguard-warp' | 'wireguard-go';
  name: string;
  listenPort: number;
  listenIp: string;
  enable: boolean;
  addressIpv4: string;
  addressIpv6: string;
  mtu: number;
  dns: string;
  privateKey: string;
  publicKey: string;
  endpointHost: string;
  postUp?: string;
  postDown?: string;
  description: string;
  obfuscation?: {
    enabled: boolean;
    type: 'amnezia' | 'noise' | 'none';
    jc?: number;
    jmin?: number;
    jmax?: number;
    s1?: number;
    s2?: number;
    h1?: string;
    h2?: string;
    h3?: string;
    h4?: string;
  };
}

export interface WireguardPeer {
  clientRevision?:string;
  clientConfig?:string;
  id: string;
  name: string;
  inboundTag?: string;
  allowedIps: string;
  publicKey: string;
  privateKey: string;
  presharedKey?: string;
  persistentKeepalive: number;
  enabled: boolean;
  createdAt: string;
  lastHandshake?: string;
  transferRx: string;
  transferTx: string;
  clientId?: string;
  trafficLimitGb?: number;
  expiresAt?: string;
  amneziaParams?: {
    jc: number;
    jmin: number;
    jmax: number;
    s1: number;
    s2: number;
    h1: string;
    h2: string;
    h3: string;
    h4: string;
  };
}

export interface WireguardActiveSession {
  id: string;
  peerId: string;
  peerName: string;
  allowedIp: string;
  endpoint: string;
  latestHandshake: string;
  transferRx: string;
  transferTx: string;
  pingMs: number;
  inboundTag: string;
  status: 'active' | 'idle';
}

export interface WireguardConfig {
  serverConfig?:string;
  interfaceName: string;
  enabled: boolean;
  listenPort: number;
  privateKey: string;
  publicKey: string;
  addressIpv4: string;
  addressIpv6: string;
  mtu: number;
  dns: string;
  postUp: string;
  postDown: string;
  endpointHost: string;
  kernelModuleLoaded: boolean;
  inboundListeners: WireguardInboundListener[];
  peers: WireguardPeer[];
  activeSessions?: WireguardActiveSession[];
}

export interface SshInboundListener {
  id: string;
  tag: string;
  protocol: 'ssh-direct' | 'ssh-ws' | 'ssh-tls' | 'badvpn-udpgw';
  name: string;
  listen: string;
  port: number;
  enable: boolean;
  transport: 'tcp' | 'ws' | 'tls' | 'udp';
  path?: string;
  sni?: string;
  cipherSuites?: string[];
  banner?: string;
  description: string;
}

export interface SshUserAccount {
  id: string;
  username: string;
  password: string;
  inboundTag?: string;
  expiresAt: string;
  maxLogins: number;
  enabled: boolean;
  trafficUsedGb: number;
  trafficLimitGb: number;
  createdAt: string;
  clientId?: string;
}

export interface SshActiveSession {
  id: string;
  username: string;
  clientIp: string;
  connectedAt: string;
  pid: number;
  port: number;
  protocol?: string;
}

export interface SshDaemonConfig {
  enabled: boolean;
  dropbearPort: number;
  opensshPort: number;
  badvpnPort: number;
  badvpnEnabled: boolean;
  badvpnMaxConnections: number;
  wsProxyPort: number;
  wsProxyEnabled: boolean;
  wsPath?: string;
  tlsProxyPort: number;
  tlsProxyEnabled: boolean;
  tlsSni?: string;
  passwordAuth: boolean;
  pubkeyAuth: boolean;
  banner: string;
  maxSessionsPerUser: number;
  inboundListeners: SshInboundListener[];
  users: SshUserAccount[];
  activeSessions: SshActiveSession[];
}
