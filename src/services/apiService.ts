import {webRpcResponse} from './webRpc';
/**
 * Sorna VPN - Frontend API Service Boundary
 * 
 * =========================================================================
 * EXPECTED API CONTRACT — BACKEND INTEGRATION REQUIRED
 * =========================================================================
 * 
 * Note for Codex and Backend Engineers:
 * This service defines the abstract contract expected by the Sorna VPN UI.
 * In this standalone frontend prototype, calls are serviced by an in-memory
 * reactive mock engine initialized from `/src/data/initialState.ts`.
 * When connecting to the authoritative Sorna VPN Control Plane / Server Agent,
 * replace this implementation or configure an HTTP/gRPC transport adapter.
 */

import { 
  ServerNode, 
  VPNClient, 
  ProtocolDefinition, 
  TunnelNode, 
  RoutingRule, 
  SSLCertificate, 
  SystemLogEntry, 
  CountryRoutingProfile,
  InstallationDraft,
  PanelAccessSettings,
  GlobalDnsSettings,
  InstallationTask,
  DiagnosticReport,
  DiagnosticItem
} from '../types';
import { INITIAL_SERVERS, INITIAL_CLIENTS, INITIAL_TUNNELS, INITIAL_ROUTES, INITIAL_CERTIFICATES, INITIAL_LOGS, INITIAL_PANEL_ACCESS, DEFAULT_INSTALLATION_DRAFT, INSTALLATION_TASKS } from '../data/initialState';
import { INITIAL_PROTOCOLS } from '../data/protocolsCatalog';
import { INITIAL_GLOBAL_DNS } from '../data/initialState';
import { INITIAL_COUNTRY_PROFILES } from '../data/countryProfiles';
import { wireguardAndSshService } from './wireguardAndSshService';
import { xrayInboundService } from './xrayInboundService';
import { managedDomainService } from './managedDomainService';
import { desktopBridge } from './desktopProvisioning';
import { isLiveServer, liveServerDetected } from './liveMode';

export { managedDomainService };

export interface SSHTestResult {
  success: boolean;
  status: 'connected' | 'auth_failed' | 'timeout' | 'unreachable' | 'permission_denied';
  latencyMs: number;
  osInfo?: string;
  architecture?: string;
  errorMessage?: string;
}

export interface RouteSimulationResult {
  matchedRuleId: string;
  matchedRuleName: string;
  action: string;
  resolvedServer: string;
  dnsDecision: string;
  explanation: string;
}

export class SornaApiService {
  private servers: ServerNode[] = [...INITIAL_SERVERS];
  private clients: VPNClient[] = [...INITIAL_CLIENTS];
  private protocols: ProtocolDefinition[] = [...INITIAL_PROTOCOLS];
  private tunnels: TunnelNode[] = [...INITIAL_TUNNELS];
  private routes: RoutingRule[] = [...INITIAL_ROUTES];
  private certificates: SSLCertificate[] = [...INITIAL_CERTIFICATES];
  private logs: SystemLogEntry[] = [...INITIAL_LOGS];
  private countryProfiles: CountryRoutingProfile[] = [...INITIAL_COUNTRY_PROFILES];

  // -------------------------------------------------------------
  // PROVISIONING & INSTALLER CONTRACTS
  // -------------------------------------------------------------

  /**
   * CONTRACT: POST /api/v1/provision/test-ssh
   * Tests SSH connection to a target machine before provisioning.
   */
  async testSSHConnection(ip: string, port: number, username: string, authMethod: string, credentials?: {sshPassword?:string;privateKey?:string}, connectAsMain = false): Promise<SSHTestResult> {
    const bridge=desktopBridge();
    if(bridge) return bridge.testSSH({ip,sshPort:port,sshUsername:username,authMethod,...credentials,connectAsMain});
    return {success:false,status:'unreachable',latencyMs:0,errorMessage:'Real SSH requires the installed Sorna Windows application.'};
    /* Original mock kept below for reference; never used for SSH verification.
    await new Promise(r => setTimeout(r, 900));
    if (!ip || ip.trim() === '') {
      return {
        success: false,
        status: 'unreachable',
        latencyMs: 0,
        errorMessage: 'Invalid IP address or hostname.'
      };
    }
    // Simulation: if IP contains 'fail', simulate error for testing failure UX
    if (ip.includes('fail') || ip.includes('999')) {
      return {
        success: false,
        status: 'auth_failed',
        latencyMs: 140,
        errorMessage: 'Authentication rejected: Invalid credentials or key mismatch for user ' + username
      };
    }
    return {
      success: true,
      status: 'connected',
      latencyMs: Math.floor(20 + Math.random() * 30),
      osInfo: 'Ubuntu 24.04.1 LTS (Linux 6.8.0-31-generic)',
      architecture: 'x86_64 (4 vCPU, 8 GB RAM)'
    };
    */
  }

  // -------------------------------------------------------------
  // SERVERS CONTRACTS
  // -------------------------------------------------------------

  /** CONTRACT: GET /api/v1/servers */
  async getPanelAccess(): Promise<PanelAccessSettings> {
    return { ...INITIAL_PANEL_ACCESS };
  }
  async getGlobalDns(): Promise<GlobalDnsSettings> {
    return {...INITIAL_GLOBAL_DNS};
  }

  async getServers(): Promise<ServerNode[]> {
    return [...this.servers];
  }

  /** CONTRACT: POST /api/v1/servers */
  async addServer(server: Partial<ServerNode>): Promise<ServerNode> {
    const newServer: ServerNode = {
      id: 'srv-' + Date.now().toString(36),
      name: server.name || 'New Node',
      country: server.country || 'Custom Location',
      countryCode: server.countryCode || 'UN',
      city: server.city || 'Data Center',
      ip: server.ip || '0.0.0.0',
      role: server.role || 'MULTI-LOCATION',
      ssh: server.ssh || { username: 'root', authMethod: 'password', port: 22 },
      status: 'healthy',
      latencyMs: 45,
      uptime: '1h 00m',
      cpuUsage: 14,
      ramUsage: 22,
      diskUsage: 19,
      networkRxMbps: 5.2,
      networkTxMbps: 12.8,
      activeClients: 0,
      protocolsCount: 3,
      isExitEligible: true,
      version: 'v2.4.1 (Linux 6.8)',
      lastSeen: 'Just now'
    };
    this.servers.push(newServer);
    return newServer;
  }

  /** CONTRACT: POST /api/v1/servers/:id/restart */
  async restartServer(id: string): Promise<boolean> {
    const srv = this.servers.find(s => s.id === id);
    if (srv) {
      srv.status = 'warning';
      setTimeout(() => { srv.status = 'healthy'; }, 2500);
      this.logs.unshift({
        id: 'log-' + Date.now(),
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
        severity: 'audit',
        category: 'system',
        source: 'WebAdminUI',
        target: srv.name,
        message: `Restart requested for server ${srv.name} (${srv.ip}).`,
        result: 'success'
      });
      return true;
    }
    return false;
  }

  /** CONTRACT: DELETE /api/v1/servers/:id */
  async removeServer(id: string): Promise<boolean> {
    const srv = this.servers.find(s => s.id === id);
    if (srv && srv.role !== 'MAIN') {
      this.servers = this.servers.filter(s => s.id !== id);
      this.logs.unshift({
        id: 'log-' + Date.now(),
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
        severity: 'audit',
        category: 'system',
        source: 'ClusterManager',
        target: srv.name,
        message: `Server node ${srv.name} (${srv.ip}) decommissioned from cluster.`,
        result: 'success'
      });
      return true;
    }
    return false;
  }

  // -------------------------------------------------------------
  // CLIENTS CONTRACTS
  // -------------------------------------------------------------

  /** CONTRACT: GET /api/v1/clients */
  async getClientProfileBundle(id:string):Promise<{clientId:string;profiles:Array<{serverId:string;serverHost:string;links:Array<{uri:string}>;wireguardConfig?:string;ssh?:Record<string,string|number>}>}> {
    throw new Error('Live profile export requires a connected control plane');
  }
  async getClients(): Promise<VPNClient[]> {
    return [...this.clients];
  }

  /** CONTRACT: POST /api/v1/clients */
  async createClient(client: Partial<VPNClient>): Promise<VPNClient> {
    const uuid = 'c' + Math.random().toString(36).substring(2, 10) + '-' + Math.random().toString(36).substring(2, 6);
    const clientProtocols = client.protocols || ['VLESS-REALITY'];
    
    // Generate SSH credentials if SSH protocol is included
    const hasSsh = clientProtocols.some(p => p.toUpperCase().includes('SSH'));
    let sshUser = client.sshUsername;
    let sshPass = client.sshPassword;
    if (hasSsh && !sshUser) {
      const sanitizedName = (client.name || 'user').toLowerCase().replace(/[^a-z0-9]/g, '_').substring(0, 10);
      sshUser = `${sanitizedName}_${Math.random().toString(36).substring(2, 6)}`;
      sshPass = client.sshPassword || ('Pass#' + Math.random().toString(36).substring(2, 8) + '!');
    }

    // Generate WireGuard credentials if WireGuard protocol is included
    const hasWg = clientProtocols.some(p => p.toUpperCase().includes('WIREGUARD') || p.toUpperCase().includes('AMNEZIA'));
    let wgPub = client.wgPublicKey;
    let wgPriv = client.wgPrivateKey;
    let wgPsk = client.wgPresharedKey;
    let wgIps = client.wgAllowedIps;
    const wgTag = client.wgInboundTag || (clientProtocols.some(p => p.toUpperCase().includes('AMNEZIA')) ? 'inbound-awg-obfs' : 'inbound-wg-kernel');
    
    if (hasWg) {
      if (!wgPub || !wgPriv) {
        const keys = wireguardAndSshService.generateKeyPair();
        wgPub = keys.publicKey;
        wgPriv = keys.privateKey;
      }
      if (!wgPsk && client.wgPresharedKey !== '') {
        wgPsk = wireguardAndSshService.generatePresharedKey();
      }
      if (!wgIps) {
        wgIps = wireguardAndSshService.getNextPeerIp(wgTag);
      }
    }

    const expiryIso = client.expiresAt || new Date(Date.now() + 60 * 86400000).toISOString();

    const newClient: VPNClient = {
      id: 'cli-' + Date.now().toString(36),
      name: client.name || 'New Client',
      email: client.email || '',
      status: 'ACTIVE',
      uuid,
      assignedServerIds: client.assignedServerIds || ['srv-de-01'],
      protocols: clientProtocols,
      trafficUsedGb: 0,
      trafficLimitGb: client.trafficLimitGb ?? 50,
      expiresAt: expiryIso,
      createdAt: new Date().toISOString(),
      onlineNow: false,
      activeDevicesCount: 0,
      maxDevices: client.maxDevices ?? 2,
      maxSessions: client.maxSessions ?? 2,
      currentSessions: [],
      devices: [],
      subscriptionUrl: `https://de.sorna-infra.net/sub/${uuid.replace(/-/g, '')}`,
      notes: client.notes || '',
      sshUsername: sshUser,
      sshPassword: sshPass,
      sshInboundTag: client.sshInboundTag || 'inbound-ssh-dropbear',
      wgPublicKey: wgPub,
      wgPrivateKey: wgPriv,
      wgPresharedKey: wgPsk,
      wgAllowedIps: wgIps,
      wgInboundTag: wgTag,
      inboundTags: client.inboundTags,
      trojanPassword: client.trojanPassword || uuid,
      ssPassword: client.ssPassword
    };

    // Auto-sync client with all targeted Xray Inbounds
    xrayInboundService.syncClientToInbounds(newClient, client.inboundTags);

    // Auto-create SSH user account in SSH daemon
    if (hasSsh && sshUser && sshPass) {
      wireguardAndSshService.addUser({
        username: sshUser,
        password: sshPass,
        inboundTag: newClient.sshInboundTag,
        expiresAt: expiryIso.split('T')[0],
        maxLogins: newClient.maxSessions,
        enabled: true,
        trafficLimitGb: newClient.trafficLimitGb,
        clientId: newClient.id
      });
    }

    // Auto-create WireGuard peer in WireGuard daemon
    if (hasWg && wgPub && wgPriv && wgIps) {
      wireguardAndSshService.addPeer({
        name: newClient.name.toLowerCase().replace(/[^a-z0-9]/g, '-'),
        inboundTag: wgTag,
        allowedIps: wgIps,
        publicKey: wgPub,
        privateKey: wgPriv,
        presharedKey: wgPsk,
        persistentKeepalive: 25,
        enabled: true,
        clientId: newClient.id,
        trafficLimitGb: newClient.trafficLimitGb,
        expiresAt: expiryIso.split('T')[0]
      });
    }

    this.clients.unshift(newClient);
    return newClient;
  }

  /** CONTRACT: DELETE /api/v1/clients/:id */
  async deleteClient(id: string): Promise<boolean> {
    const client = this.clients.find(c => c.id === id);
    if (client) {
      // Sync Xray inbounds removal
      xrayInboundService.removeClientFromAllInbounds(client.id);

      // Sync SSH user deletion
      if (client.sshUsername) {
        const sshCfg = wireguardAndSshService.getSshConfig();
        const user = sshCfg.users.find(u => u.username === client.sshUsername || u.clientId === client.id);
        if (user) {
          wireguardAndSshService.deleteUser(user.id);
        }
      }
      // Sync WireGuard peer deletion
      const wgCfg = wireguardAndSshService.getWgConfig();
      const peer = wgCfg.peers.find(p => p.clientId === client.id || p.publicKey === client.wgPublicKey);
      if (peer) {
        wireguardAndSshService.deletePeer(peer.id);
      }
    }
    this.clients = this.clients.filter(c => c.id !== id);
    return true;
  }

  /** CONTRACT: PATCH /api/v1/clients/:id */
  async updateClient(id: string, updates: Partial<VPNClient>): Promise<VPNClient | null> {
    const client = this.clients.find(c => c.id === id);
    if (client) {
      const prevUser = client.sshUsername;
      Object.assign(client, updates);

      // Sync Xray inbounds
      xrayInboundService.syncClientToInbounds(client, client.inboundTags);

      // Sync SSH user if needed
      if (client.sshUsername) {
        const sshCfg = wireguardAndSshService.getSshConfig();
        const existing = sshCfg.users.find(u => u.username === (prevUser || client.sshUsername) || u.clientId === client.id);
        if (existing) {
          wireguardAndSshService.updateUser(existing.id, {
            username: client.sshUsername,
            ...(client.sshPassword ? { password: client.sshPassword } : {}),
            ...(client.sshInboundTag ? { inboundTag: client.sshInboundTag } : {}),
            enabled: client.status === 'ACTIVE',
            ...(client.expiresAt ? { expiresAt: client.expiresAt.split('T')[0] } : {}),
            trafficLimitGb: client.trafficLimitGb
          });
        }
      }

      // Sync WireGuard peer if needed
      const wgCfg = wireguardAndSshService.getWgConfig();
      const existingPeer = wgCfg.peers.find(p => p.clientId === client.id || p.publicKey === client.wgPublicKey);
      if (existingPeer) {
        wireguardAndSshService.updatePeer(existingPeer.id, {
          name: client.name.toLowerCase().replace(/[^a-z0-9]/g, '-'),
          enabled: client.status === 'ACTIVE',
          ...(client.wgAllowedIps ? { allowedIps: client.wgAllowedIps } : {}),
          ...(client.wgPublicKey ? { publicKey: client.wgPublicKey } : {}),
          ...(client.wgPrivateKey ? { privateKey: client.wgPrivateKey } : {}),
          ...(client.wgPresharedKey !== undefined ? { presharedKey: client.wgPresharedKey } : {}),
          ...(client.wgInboundTag ? { inboundTag: client.wgInboundTag } : {}),
          trafficLimitGb: client.trafficLimitGb,
          ...(client.expiresAt ? { expiresAt: client.expiresAt.split('T')[0] } : {})
        });
      }

      return { ...client };
    }
    return null;
  }

  /** CONTRACT: POST /api/v1/clients/:id/reset-traffic */
  async resetClientTraffic(id: string): Promise<boolean> {
    const client = this.clients.find(c => c.id === id);
    if (client) {
      client.trafficUsedGb = 0;
      xrayInboundService.resetClientTrafficInAllInbounds(client.id);
      this.logs.unshift({
        id: 'log-' + Date.now(),
        timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
        severity: 'audit',
        category: 'audit',
        source: 'ClientManager',
        target: `${client.name} (${client.id})`,
        message: `Traffic quota counter reset to 0 GB by admin.`,
        result: 'success'
      });
      return true;
    }
    return false;
  }

  /** CONTRACT: PATCH /api/v1/clients/:id/status */
  async updateClientStatus(id: string, status: any): Promise<boolean> {
    const client = this.clients.find(c => c.id === id);
    if (client) {
      client.status = status;
      return true;
    }
    return false;
  }

  // -------------------------------------------------------------
  // PROTOCOLS CONTRACTS
  // -------------------------------------------------------------

  /** CONTRACT: GET /api/v1/protocols */
  async getProtocols(): Promise<ProtocolDefinition[]> {
    return [...this.protocols];
  }

  /** CONTRACT: POST /api/v1/protocols */
  async addProtocol(proto: Partial<ProtocolDefinition>): Promise<ProtocolDefinition> {
    const id = proto.id || 'inbound-' + Date.now().toString(36);
    const newProto: ProtocolDefinition = {
      id,
      category: proto.category || 'xray',
      name: proto.name || 'Custom Inbound',
      code: proto.code || (proto.name ? proto.name.toLowerCase().replace(/[^a-z0-9]/g, '-') : 'custom-inbound'),
      description: proto.description || 'Custom cryptographic transport inbound listener for client proxies.',
      defaultPort: Number(proto.defaultPort) || 443,
      transport: proto.transport || 'TCP',
      security: proto.security || 'TLS',
      enabled: proto.enabled ?? true,
      requirements: proto.requirements || ['Valid TLS Domain'],
      capabilities: proto.capabilities || ['Anti-DPI', 'Multi-User'],
      connectedClients: 0,
      rawConfigTemplate: proto.rawConfigTemplate || JSON.stringify({
        tag: proto.code || 'inbound-' + id,
        port: Number(proto.defaultPort) || 443,
        protocol: proto.category === 'xray' ? (proto.name?.toLowerCase().includes('trojan') ? 'trojan' : 'vless') : 'dokodemo-door',
        settings: {
          clients: [],
          decryption: "none"
        },
        streamSettings: {
          network: (proto.transport || 'tcp').toLowerCase(),
          security: (proto.security || 'tls').toLowerCase()
        }
      }, null, 2)
    };
    this.protocols.push(newProto);
    return newProto;
  }

  /** CONTRACT: DELETE /api/v1/protocols/:id */
  async deleteProtocol(id: string): Promise<boolean> {
    this.protocols = this.protocols.filter(p => p.id !== id);
    return true;
  }

  /** CONTRACT: PATCH /api/v1/protocols/:id/toggle */
  async toggleProtocol(id: string): Promise<boolean> {
    const proto = this.protocols.find(p => p.id === id);
    if (proto) {
      proto.enabled = !proto.enabled;
      return true;
    }
    return false;
  }

  // -------------------------------------------------------------
  // TUNNELS CONTRACTS
  // -------------------------------------------------------------

  /** CONTRACT: GET /api/v1/tunnels */
  async getTunnels(): Promise<TunnelNode[]> {
    return [...this.tunnels];
  }

  async updateTunnel(id:string,updates:Partial<TunnelNode>):Promise<boolean>{
    this.tunnels=this.tunnels.map(row=>row.id===id?{...row,...updates}:row);return true;
  }

  async removeTunnel(id:string):Promise<boolean>{
    this.tunnels=this.tunnels.filter(row=>row.id!==id);return true;
  }

  async testTunnel(id: string): Promise<boolean> {
    return this.tunnels.some(tunnel => tunnel.id === id);
  }

  /** CONTRACT: POST /api/v1/tunnels/:id/restart */
  async restartTunnel(id: string): Promise<boolean> {
    const tunnel = this.tunnels.find(t => t.id === id);
    if (tunnel) {
      tunnel.reconnectState = 'reconnecting';
      setTimeout(() => {
        tunnel.reconnectState = 'connected';
        tunnel.lastHandshake = '1s ago';
      }, 1500);
      return true;
    }
    return false;
  }

  // -------------------------------------------------------------
  // ROUTING & COUNTRY ROUTING CONTRACTS
  // -------------------------------------------------------------

  /** CONTRACT: GET /api/v1/routes */
  async getRoutes(): Promise<RoutingRule[]> {
    return [...this.routes];
  }

  /** CONTRACT: POST /api/v1/routes */
  async addRoute(rule: Partial<RoutingRule>): Promise<RoutingRule> {
    const newRule: RoutingRule = {
      id: 'rule-' + Date.now().toString(36),
      priority: this.routes.length + 1,
      name: rule.name || 'Custom Rule',
      source: rule.source || 'All Clients',
      destination: rule.destination || 'example.com',
      destType: rule.destType || 'domain',
      protocol: rule.protocol || 'Any',
      action: rule.action || 'VPN',
      enabled: true,
      description: rule.description || ''
    };
    this.routes.push(newRule);
    return newRule;
  }

  /** CONTRACT: GET /api/v1/routes/country-profiles */
  async getCountryProfiles(): Promise<CountryRoutingProfile[]> {
    return [...this.countryProfiles];
  }

  async updateCountryProfile(id:string,changes:Partial<Pick<CountryRoutingProfile,'mode'|'dnsMode'>>):Promise<CountryRoutingProfile[]>{
    this.countryProfiles=this.countryProfiles.map(profile=>profile.id===id?{...profile,...changes}:profile);
    return [...this.countryProfiles];
  }

  /**
   * CONTRACT: POST /api/v1/routes/simulate
   * Frontend route simulation engine
   */
  simulateRoute(input: string, clientName: string, targetServer: string): RouteSimulationResult {
    const query = input.trim().toLowerCase();
    
    // Check if matching Iranian domain or IP
    if (query.endsWith('.ir') || query.includes('shaparak') || query.includes('asanpardakht') || query.startsWith('5.') || query.startsWith('91.92.')) {
      return {
        matchedRuleId: 'rule-01',
        matchedRuleName: 'Bypass Iranian Banking & Gov CIDRs (Iran Direct)',
        action: 'DIRECT',
        resolvedServer: 'Native Client ISP (No VPN Egress)',
        dnsDecision: 'Split DNS - Local ISP DNS Resolver',
        explanation: 'Destination matched Iran GeoIP/GeoSite database rule #1. Traffic will bypass the VPN tunnel completely for zero latency and banking compliance.'
      };
    }
    
    // Check if ad/telemetry domain
    if (query.includes('analytics') || query.includes('doubleclick') || query.includes('telemetry') || query.includes('ads.')) {
      return {
        matchedRuleId: 'rule-02',
        matchedRuleName: 'Block Known Ad / Telemetry Trackers',
        action: 'BLOCK',
        resolvedServer: 'Null Ingress (0.0.0.0 sinkhole)',
        dnsDecision: 'NXDOMAIN returned by Sorna Smart DNS',
        explanation: 'Destination matched tracking and advertisement category. The server agent terminates and drops the socket.'
      };
    }

    // Check if streaming
    if (query.includes('netflix') || query.includes('spotify') || query.includes('hulu') || query.includes('disney')) {
      return {
        matchedRuleId: 'rule-03',
        matchedRuleName: 'Route Streaming via US Exit',
        action: 'EXIT SERVER',
        resolvedServer: 'US-Virginia-Exit (198.51.100.89)',
        dnsDecision: 'Remote DNS via Ashburn Exit Node',
        explanation: 'Destination matched streaming category. Routed through US residential/datacenter exit node to satisfy regional licensing.'
      };
    }

    // Default VPN
    return {
      matchedRuleId: 'rule-04',
      matchedRuleName: 'Default Encrypted VPN Egress (0.0.0.0/0)',
      action: 'VPN',
      resolvedServer: targetServer || 'DE-Frankfurt-Main (185.194.218.42)',
      dnsDecision: 'Encrypted DNS over TLS (DoT - Cloudflare 1.1.1.1)',
      explanation: 'Traffic does not match any domestic bypass or ad filters. Encrypted via VLESS/WireGuard through primary international exit server.'
    };
  }

  // -------------------------------------------------------------
  // CERTIFICATES & MANAGED DOMAIN CONTRACTS
  // -------------------------------------------------------------

  /** CONTRACT: GET /api/v1/certificates */
  async getCertificates(): Promise<SSLCertificate[]> {
    return [...this.certificates];
  }

  /** CONTRACT: POST /api/v1/certificates/:id/renew */
  async renewCertificate(id: string): Promise<boolean> {
    const cert = this.certificates.find(c => c.id === id);
    if (cert) {
      cert.status = 'Healthy';
      cert.daysRemaining = 90;
      cert.renewalState = 'automatic';
      return true;
    }
    return false;
  }

  async validateCertDns(domain: string, serverIp?: string): Promise<import('../types').DnsValidationStatus> {
    return 'verified';
  }

  async issueUserDomainCert(params: {domain: string; serverId: string; email?: string; autoRenew?: boolean; keyType?: 'RSA-2048' | 'ECC-P256' | 'ECC-P384'}): Promise<SSLCertificate> {
    throw new Error('Certificate issuance requires a connected server');
  }

  async toggleCertAutoRenew(id: string): Promise<boolean> {
    const cert = this.certificates.find(c => c.id === id);
    if (!cert) return false;
    cert.autoRenew = !cert.autoRenew;
    cert.renewalState = cert.autoRenew ? 'automatic' : 'manual';
    return true;
  }

  /** CONTRACT: GET /api/v1/managed-domains */
  async getManagedDomains() {
    return managedDomainService.listManagedDomains();
  }

  /** CONTRACT: POST /api/v1/managed-domains */
  async createManagedDomain(params: any, onProgress?: any) {
    return managedDomainService.createManagedDomain(params, onProgress);
  }

  /** CONTRACT: POST /api/v1/managed-domains/:id/check-dns */
  async checkManagedDomainDns(id: string) {
    return managedDomainService.checkDnsPropagation(id);
  }

  /** CONTRACT: POST /api/v1/managed-domains/:id/regenerate */
  async regenerateManagedDomain(id: string, onProgress?: any) {
    return managedDomainService.regenerateHostname(id, onProgress);
  }

  /** CONTRACT: DELETE /api/v1/managed-domains/:id */
  async deleteManagedDomain(id: string, options?: any) {
    return managedDomainService.deleteManagedDomain(id, options);
  }

  // -------------------------------------------------------------
  // LOGS CONTRACTS
  // -------------------------------------------------------------

  /** CONTRACT: GET /api/v1/logs */
  async getLogs(): Promise<SystemLogEntry[]> {
    return [...this.logs];
  }
  async clearLogs(): Promise<SystemLogEntry[]> {
    this.logs = [];
    return [];
  }

  /** CONTRACT: POST /api/v1/diagnostics/run */
  async runDiagnostics(options?: { target?: string }): Promise<DiagnosticReport> {
    const timestamp = Date.now();
    return {
      timestamp,
      overallStatus: 'unavailable',
      items: [
        {
          id: 'tcp-inbound',
          name: 'Port 443 TCP Handshake (REALITY)',
          target: '127.0.0.1:443',
          status: 'unavailable',
          explanation: 'Offline preview mode: live server not connected. Connect an active Ubuntu server in Management mode to probe live network.'
        },
        {
          id: 'udp-wireguard',
          name: 'WireGuard UDP Roundtrip',
          target: '127.0.0.1:51820',
          status: 'unavailable',
          explanation: 'Offline preview mode: live server not connected. Connect an active Ubuntu server in Management mode to probe live network.'
        },
        {
          id: 'sni-fallback',
          name: 'SNI Fallback Camouflage',
          target: 'yahoo.com:443',
          status: 'unavailable',
          explanation: 'Offline preview mode: live server not connected. Connect an active Ubuntu server in Management mode to probe live network.'
        },
        {
          id: 'dns-resolution',
          name: 'DNS Resolution Check',
          target: 'github.com:443',
          status: 'unavailable',
          explanation: 'Offline preview mode: live server not connected. Connect an active Ubuntu server in Management mode to probe live network.'
        }
      ],
      logs: [
        'Automated diagnostics executed in offline preview mode.',
        'Overall Status: UNAVAILABLE (No authoritative server control plane connected).',
        'Connect an active Ubuntu server to run live DPI and packet handshake verification.'
      ]
    };
  }
}

const previewApi = new SornaApiService();
export const apiService = new Proxy(previewApi, {
  get(target, property, receiver) {
    const original=Reflect.get(target,property,receiver);
    if(typeof original!=='function')return original;
    if(property==='testSSHConnection')return original.bind(target);
    return (...args:unknown[])=> {
      const bridge=desktopBridge();
      if(property==='simulateRoute'){if(liveServerDetected())throw new Error('Live route simulation is not implemented');return original.apply(target,args);}
      if(bridge)return bridge.rpc(String(property),args);
      return isLiveServer().then(live=>{
        if(!live)return original.apply(target,args);
        return webRpcResponse(String(property),args).then(async res=>{const value=await res.json();if(!res.ok || value.error)throw new Error(value.error || 'Control plane request failed');return value.result;});
      });
    };
  }
});
