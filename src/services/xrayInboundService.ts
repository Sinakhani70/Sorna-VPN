import { 
  XrayInbound, 
  XrayClient, 
  XrayProtocolType, 
  XrayTransportType, 
  XraySecurityType, 
  XrayValidationResult, 
  XrayConfigDiff, 
  XrayConfigDiffField,
  XrayInboundTemplate
} from '../types/xray';
import { VPNClient } from '../types';
import {isLiveServer,liveServerDetected} from './liveMode';
import {liveRpc} from './liveRpc';
import nacl from 'tweetnacl';
import {secureUuid,securePassword,secureShortId} from './secureCredentials';
import { 
  DEFAULT_XRAY_CAPABILITY_PROFILE, 
  checkCombinationValidity 
} from './xrayCapabilities';

const STORAGE_KEY = 'sorna_xray_inbounds_v2';

/**
 * Built-in initial inbounds reflecting Sorna defaults
 */
const INITIAL_INBOUNDS: XrayInbound[] = [
  {
    id: 'inbound-vless-reality-443',
    serverId: 'srv-de-01',
    serverName: 'DE-Frankfurt-Main',
    remark: 'VLESS REALITY Stealth',
    enable: true,
    source: 'builtin',
    healthStatus: 'healthy',
    healthMessage: 'Active listener on 0.0.0.0:443 (Kernel BBR)',
    listen: '0.0.0.0',
    port: 443,
    tag: 'inbound-vless-443',
    protocol: 'vless',
    decryption: 'none',
    clients: [
      {
        id: 'c-admin',
        email: 'admin@sorna.local',
        uuid: '77c210ab-56ef-42d1-b582-849921ff4410',
        flow: 'xtls-rprx-vision',
        enable: true,
        expiryTime: 0,
        totalGB: 0,
        upBytes: 1073741824 * 12,
        downBytes: 1073741824 * 48,
        ipLimit: 0,
        deviceLimit: 3
      },
      {
        id: 'c-mobile',
        email: 'vip-mobile@sorna.local',
        uuid: '4f92d6e3-1a48-4c6e-8d82-e2586db703bc',
        flow: 'xtls-rprx-vision',
        enable: true,
        expiryTime: 0,
        totalGB: 100,
        upBytes: 1073741824 * 3,
        downBytes: 1073741824 * 15,
        ipLimit: 2,
        deviceLimit: 2
      }
    ],
    streamSettings: {
      network: 'tcp',
      security: 'reality',
      tcpSettings: {
        headerType: 'none'
      },
      realitySettings: {
        show: false,
        dest: 'gateway.icloud.com:443',
        serverNames: ['gateway.icloud.com', 'icloud.com'],
        privateKey: '2G...masked...secret...cM=',
        publicKey: 'v2Bw1hHk_W2y7_R5nLp8j9K3qZ1x0c7v8b4n2m1k0L4=',
        shortIds: ['a1b2c3d4e5f60718', '9c8b7a6f5e4d3c2b'],
        fingerprint: 'chrome',
        spiderX: '/'
      },
      sockopt: {
        tcpFastOpen: true,
        tproxy: 'off',
        mark: 255,
        acceptProxyProtocol: 0
      }
    },
    sniffing: {
      enabled: true,
      destOverride: ['http', 'tls', 'quic'],
      metadataOnly: false,
      routeOnly: false
    },
    fallbacks: [
      {
        id: 'fb-1',
        name: 'Apple Decoy Fallback',
        alpn: 'h2',
        path: '',
        dest: 'gateway.icloud.com:443',
        xver: 0
      }
    ],
    limits: {
      trafficLimitGB: 0,
      trafficUsedGB: 78.4,
      expiresAt: null,
      resetSchedule: 'never',
      policySource: 'sorna-client-policy-override'
    },
    advanced: {
      tag: 'inbound-vless-443',
      listen: '0.0.0.0',
      sockopt: {
        tcpFastOpen: true,
        tproxy: 'off',
        mark: 255,
        acceptProxyProtocol: 0
      }
    },
    createdAt: '2026-08-01T10:00:00Z',
    updatedAt: '2026-09-12T14:30:00Z'
  },
  {
    id: 'inbound-vless-ws-2053',
    serverId: 'srv-de-01',
    serverName: 'DE-Frankfurt-Main',
    remark: 'VLESS WebSocket TLS (CDN)',
    enable: true,
    source: 'builtin',
    healthStatus: 'healthy',
    healthMessage: 'Proxied through Cloudflare edge (WebSocket active)',
    listen: '0.0.0.0',
    port: 2053,
    tag: 'inbound-vless-ws-2053',
    protocol: 'vless',
    decryption: 'none',
    clients: [
      {
        id: 'c-cdn-user',
        email: 'cdn-user@sorna.local',
        uuid: '88c321bc-67fa-4e12-a983-959932aa5521',
        flow: '',
        enable: true,
        expiryTime: 0,
        totalGB: 50,
        upBytes: 1073741824 * 1,
        downBytes: 1073741824 * 6,
        ipLimit: 0,
        deviceLimit: 2
      }
    ],
    streamSettings: {
      network: 'ws',
      security: 'tls',
      wsSettings: {
        path: '/vless-stream',
        host: 'de.sorna-infra.net',
        earlyData: true,
        earlyDataHeaderName: 'Sec-WebSocket-Protocol'
      },
      tlsSettings: {
        serverName: 'de.sorna-infra.net',
        certificateSource: 'acme',
        certificateId: 'cert-de-01',
        alpn: ['http/1.1'],
        minVersion: '1.2',
        maxVersion: '1.3',
        rejectUnknownSni: false
      },
      sockopt: {
        tcpFastOpen: true,
        tproxy: 'off',
        mark: 255,
        acceptProxyProtocol: 0
      }
    },
    sniffing: {
      enabled: true,
      destOverride: ['http', 'tls'],
      metadataOnly: false,
      routeOnly: false
    },
    fallbacks: [],
    limits: {
      trafficLimitGB: 0,
      trafficUsedGB: 24.1,
      expiresAt: null,
      resetSchedule: 'never',
      policySource: 'sorna-client-policy-override'
    },
    advanced: {
      tag: 'inbound-vless-ws-2053',
      listen: '0.0.0.0',
      sockopt: {
        tcpFastOpen: true,
        tproxy: 'off',
        mark: 255,
        acceptProxyProtocol: 0
      }
    },
    createdAt: '2026-08-01T10:00:00Z',
    updatedAt: '2026-09-10T12:00:00Z'
  },
  {
    id: 'inbound-trojan-tls-8443',
    serverId: 'srv-de-01',
    serverName: 'DE-Frankfurt-Main',
    remark: 'Trojan TLS Direct',
    enable: true,
    source: 'builtin',
    healthStatus: 'healthy',
    healthMessage: 'ACME Let\'s Encrypt Valid (Expires in 64 days)',
    listen: '0.0.0.0',
    port: 8443,
    tag: 'inbound-trojan-8443',
    protocol: 'trojan',
    clients: [
      {
        id: 'c-trojan-1',
        email: 'office-laptop@sorna.local',
        password: 'SornaSecretPasswd2026!#',
        enable: true,
        expiryTime: 0,
        totalGB: 200,
        upBytes: 1073741824 * 4,
        downBytes: 1073741824 * 18,
        ipLimit: 1,
        deviceLimit: 1
      }
    ],
    streamSettings: {
      network: 'tcp',
      security: 'tls',
      tcpSettings: {
        headerType: 'none'
      },
      tlsSettings: {
        serverName: 'de.sorna-infra.net',
        certificateSource: 'acme',
        certificateId: 'cert-de-01',
        alpn: ['h2', 'http/1.1'],
        minVersion: '1.2',
        maxVersion: '1.3',
        rejectUnknownSni: true
      },
      sockopt: {
        tcpFastOpen: true,
        tproxy: 'off',
        mark: 255,
        acceptProxyProtocol: 0
      }
    },
    sniffing: {
      enabled: true,
      destOverride: ['http', 'tls'],
      metadataOnly: false,
      routeOnly: false
    },
    fallbacks: [
      {
        id: 'fb-tr-1',
        name: 'Decoy Nginx Webserver',
        dest: '80',
        xver: 0
      }
    ],
    limits: {
      trafficLimitGB: 0,
      trafficUsedGB: 34.6,
      expiresAt: null,
      resetSchedule: 'never',
      policySource: 'sorna-client-policy-override'
    },
    advanced: {
      tag: 'inbound-trojan-8443',
      listen: '0.0.0.0',
      sockopt: {
        tcpFastOpen: true,
        tproxy: 'off',
        mark: 255,
        acceptProxyProtocol: 0
      }
    },
    createdAt: '2026-08-01T10:00:00Z',
    updatedAt: '2026-09-08T09:15:00Z'
  },
  {
    id: 'inbound-ss-2022-8388',
    serverId: 'srv-us-02',
    serverName: 'US-Virginia-Exit',
    remark: 'Shadowsocks-2022 AEAD',
    enable: true,
    source: 'custom',
    healthStatus: 'healthy',
    healthMessage: 'BLAKE3 Key hashing enabled, high UDP throughput',
    listen: '0.0.0.0',
    port: 8388,
    tag: 'inbound-ss-8388',
    protocol: 'shadowsocks',
    ssCipher: '2022-blake3-aes-128-gcm',
    ssPassword: 'f9k2J1L8m5P0q7X4y3Z1v8B2n4M6k8L0=',
    ssNetwork: 'tcp,udp',
    clients: [
      {
        id: 'c-ss-gaming',
        email: 'gamer-lowlatency@sorna.local',
        password: 'f9k2J1L8m5P0q7X4y3Z1v8B2n4M6k8L0=',
        enable: true,
        expiryTime: 0,
        totalGB: 300,
        upBytes: 1073741824 * 8,
        downBytes: 1073741824 * 32,
        ipLimit: 0,
        deviceLimit: 3
      }
    ],
    streamSettings: {
      network: 'tcp',
      security: 'none',
      tcpSettings: {
        headerType: 'none'
      },
      sockopt: {
        tcpFastOpen: true,
        tproxy: 'off',
        mark: 255,
        acceptProxyProtocol: 0
      }
    },
    sniffing: {
      enabled: false,
      destOverride: ['http', 'tls'],
      metadataOnly: false,
      routeOnly: false
    },
    fallbacks: [],
    limits: {
      trafficLimitGB: 500,
      trafficUsedGB: 40.0,
      expiresAt: null,
      resetSchedule: 'monthly',
      policySource: 'inbound-default'
    },
    advanced: {
      tag: 'inbound-ss-8388',
      listen: '0.0.0.0',
      sockopt: {
        tcpFastOpen: true,
        tproxy: 'off',
        mark: 255,
        acceptProxyProtocol: 0
      }
    },
    createdAt: '2026-08-15T11:20:00Z',
    updatedAt: '2026-09-11T16:45:00Z'
  }
];

export const BUILT_IN_TEMPLATES: XrayInboundTemplate[] = [
  {
    id: 'tmpl-vless-reality-vision',
    name: 'VLESS REALITY + XTLS-Vision (Anti-Censorship Gold Standard)',
    description: 'Bypasses Deep Packet Inspection (DPI) with browser TLS fingerprinting and camouflage target. No SSL domain required.',
    category: 'reality',
    protocol: 'vless',
    transport: 'tcp',
    security: 'reality',
    isBuiltIn: true,
    inboundBlueprint: {
      remark: 'VLESS REALITY Vision Node',
      port: 443,
      protocol: 'vless',
      decryption: 'none',
      streamSettings: {
        network: 'tcp',
        security: 'reality',
        tcpSettings: { headerType: 'none' },
        realitySettings: {
          show: false,
          dest: 'gateway.icloud.com:443',
          serverNames: ['gateway.icloud.com', 'icloud.com'],
          privateKey: '',
          publicKey: '',
          shortIds: ['a1b2c3d4e5f60718'],
          fingerprint: 'chrome',
          spiderX: '/'
        }
      },
      sniffing: {
        enabled: true,
        destOverride: ['http', 'tls', 'quic'],
        metadataOnly: false,
        routeOnly: false
      }
    },
    get inboundConfig() {
      return this.inboundBlueprint;
    }
  },
  {
    id: 'tmpl-vless-ws-cdn',
    name: 'VLESS WebSocket + TLS (CDN Masquerade)',
    description: 'Designed for Cloudflare or ArvanCloud reverse proxying. Conceals origin server IP behind CDN edge nodes.',
    category: 'cdn',
    protocol: 'vless',
    transport: 'ws',
    security: 'tls',
    isBuiltIn: true,
    inboundBlueprint: {
      remark: 'VLESS CDN WebSocket',
      port: 2053,
      protocol: 'vless',
      decryption: 'none',
      streamSettings: {
        network: 'ws',
        security: 'tls',
        wsSettings: {
          path: '/stream-cdn',
          host: '',
          earlyData: true,
          earlyDataHeaderName: 'Sec-WebSocket-Protocol'
        }
      },
      sniffing: {
        enabled: true,
        destOverride: ['http', 'tls'],
        metadataOnly: false,
        routeOnly: false
      }
    },
    get inboundConfig() {
      return this.inboundBlueprint;
    }
  },
  {
    id: 'tmpl-trojan-grpc-tls',
    name: 'Trojan gRPC + TLS (High-Throughput Multiplexing)',
    description: 'Ultra-low overhead multiplexed streaming for desktop heavy workloads and stable mobile roaming.',
    category: 'grpc',
    protocol: 'trojan',
    transport: 'grpc',
    security: 'tls',
    isBuiltIn: true,
    inboundBlueprint: {
      remark: 'Trojan gRPC Fast',
      port: 8443,
      protocol: 'trojan',
      streamSettings: {
        network: 'grpc',
        security: 'tls',
        grpcSettings: {
          serviceName: 'trojan-grpc-service',
          multiMode: true
        }
      },
      sniffing: {
        enabled: true,
        destOverride: ['http', 'tls'],
        metadataOnly: false,
        routeOnly: false
      }
    },
    get inboundConfig() {
      return this.inboundBlueprint;
    }
  },
  {
    id: 'tmpl-ss-2022-gaming',
    name: 'Shadowsocks-2022 (UDP Gaming & Low Latency)',
    description: 'Modern BLAKE3 stream AEAD cipher. Minimal CPU utilization and native UDP packet forwarding for VOIP & online games.',
    category: 'speed',
    protocol: 'shadowsocks',
    transport: 'tcp',
    security: 'none',
    isBuiltIn: true,
    inboundBlueprint: {
      remark: 'Shadowsocks-2022 Gaming UDP',
      port: 8388,
      protocol: 'shadowsocks',
      ssCipher: '2022-blake3-aes-128-gcm',
      ssNetwork: 'tcp,udp',
      streamSettings: {
        network: 'tcp',
        security: 'none'
      }
    },
    get inboundConfig() {
      return this.inboundBlueprint;
    }
  }
];

class XrayInboundService {
  private inbounds: XrayInbound[] = [];
  private templates: XrayInboundTemplate[] = [...BUILT_IN_TEMPLATES];

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        this.inbounds = JSON.parse(raw);
      } else {
        this.inbounds = [...INITIAL_INBOUNDS];
        this.saveToStorage();
      }
    } catch {
      this.inbounds = [...INITIAL_INBOUNDS];
    }
  }

  private saveToStorage() {
    if(liveServerDetected())return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.inbounds));
    } catch (e) {
      console.error('Failed to persist inbounds to localStorage', e);
    }
  }

  // =========================================================================
  // CRUD API
  // =========================================================================

  public getInbounds(): XrayInbound[] {
    if(liveServerDetected() && !this.liveLoaded)return [];
    return [...this.inbounds];
  }

  private liveLoaded=false;
  private liveRevision:string | undefined;
  private liveBaseline:XrayInbound[]=[];

  public saveInbounds(inboundsList: XrayInbound[]): void {
    this.inbounds = [...inboundsList];
    this.saveToStorage();
  }

  public async listInbounds(): Promise<XrayInbound[]> {
    if(await isLiveServer()) {
      const rows=await liveRpc<{configRevision:string;config:any;serverId?:string;source?:XrayInbound['source'];remark?:string;tunnelId?:string;realityPublicKey?:string;enabled:boolean;running:boolean;serverName:string}[]>('getXrayInbounds');
      const revision=rows[0]?.configRevision;
      if(rows.length && (!revision || !/^[0-9a-f]{64}$/.test(revision) || rows.some(row=>row.configRevision!==revision)))throw new Error('Installed Xray revision is missing or inconsistent; update the server control plane.');
      this.liveRevision=revision;
      this.inbounds=rows.map(row=>{
        const parsed=this.parseInboundJson(JSON.stringify(row.config),row.serverId || 'main');
        if(!parsed.inbound)throw new Error(parsed.error || 'Invalid installed Xray configuration');
        if(parsed.inbound.streamSettings.realitySettings && row.realityPublicKey)parsed.inbound.streamSettings.realitySettings.publicKey=row.realityPublicKey;
        const now=new Date().toISOString();
        return {...parsed.inbound,id:row.config.tag,remark:row.remark || parsed.inbound.remark,tunnelId:row.tunnelId || '',serverId:row.serverId || 'main',serverName:row.serverName,source:row.source || 'builtin',enable:row.enabled,healthStatus:!row.enabled?'disabled':row.running?'healthy':'failed',healthMessage:row.enabled?(row.running?'Xray service active; client connectivity not verified':'Xray service is inactive'):'Listener disabled',limits:{trafficLimitGB:0,trafficUsedGB:0,expiresAt:null,resetSchedule:'never',policySource:'unavailable'},advanced:{tag:row.config.tag,listen:row.config.listen||'0.0.0.0'},createdAt:now,updatedAt:now} as XrayInbound;
      });
      this.liveLoaded=true;
      this.liveBaseline=JSON.parse(JSON.stringify(this.inbounds));
    }
    return [...this.inbounds];
  }

  public async getInbound(id: string): Promise<XrayInbound | null> {
    const found = this.inbounds.find(i => i.id === id);
    return found ? { ...found } : null;
  }

  public async createInbound(inboundData: Omit<XrayInbound, 'id' | 'createdAt' | 'updatedAt'>): Promise<XrayInbound> {
    const now = new Date().toISOString();
    const id = `inbound-${inboundData.protocol}-${Date.now()}`;
    
    const newInbound: XrayInbound = {
      ...inboundData,
      id,
      createdAt: now,
      updatedAt: now,
      hasPendingChanges: true,
      healthStatus: 'pending-apply'
    };

    this.inbounds.push(newInbound);
    this.saveToStorage();
    return newInbound;
  }

  public async updateInbound(id: string, updates: Partial<XrayInbound>): Promise<XrayInbound> {
    const idx = this.inbounds.findIndex(i => i.id === id);
    if (idx === -1) throw new Error(`Inbound with ID "${id}" not found`);

    const existing = this.inbounds[idx];
    const updated: XrayInbound = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
      hasPendingChanges: true,
      healthStatus: 'pending-apply'
    };

    this.inbounds[idx] = updated;
    this.saveToStorage();
    return updated;
  }

  public async duplicateInbound(id: string): Promise<XrayInbound> {
    const original = await this.getInbound(id);
    if (!original) throw new Error(`Inbound "${id}" not found`);

    const randomPort = this.generateRandomPort(this.inbounds.map(i => i.port));
    const newTag = `inbound-${original.protocol}-${randomPort}`;

    const cloned: XrayInbound = {
      ...JSON.parse(JSON.stringify(original)),
      id: `inbound-${original.protocol}-${Date.now()}`,
      remark: `${original.remark} (Copy)`,
      source: 'custom',
      port: randomPort,
      tag: newTag,
      enable: true,
      healthStatus: 'pending-apply',
      hasPendingChanges: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Regenerate unique client UUIDs / passwords to avoid collisions
    cloned.clients = cloned.clients.map((c, i) => ({
      ...c,
      id: `c-copy-${Date.now()}-${i}`,
      email: `copy-${c.email}`,
      uuid: original.protocol === 'vless' || original.protocol === 'vmess' ? this.generateUUID() : undefined,
      password: original.protocol === 'trojan' || original.protocol === 'shadowsocks' ? this.generatePassword() : undefined
    }));

    this.inbounds.push(cloned);
    this.saveToStorage();
    return cloned;
  }

  public async toggleInbound(id: string): Promise<XrayInbound> {
    const inbound = await this.getInbound(id);
    if (!inbound) throw new Error(`Inbound "${id}" not found`);
    return this.updateInbound(id, { enable: !inbound.enable });
  }

  public async deleteInbound(id: string): Promise<void> {
    const idx = this.inbounds.findIndex(i => i.id === id);
    if (idx === -1) throw new Error(`Inbound "${id}" not found`);
    
    // Prevent deletion of built-in inbounds directly
    if (this.inbounds[idx].source === 'builtin') {
      throw new Error('Built-in Sorna preset inbounds cannot be deleted. You can disable them or clone them as custom.');
    }

    this.inbounds.splice(idx, 1);
    this.saveToStorage();
  }

  // =========================================================================
  // APPLY / COMMIT TO CORE WORKFLOW (SIMULATED BACKEND CONTRACT)
  // =========================================================================

  public async applyPendingChanges(inboundsToApply?: XrayInbound[]): Promise<{ success: boolean; message: string }> {
    if(await isLiveServer()) {
      const rows=inboundsToApply || this.inbounds;
      const fixed=(row:XrayInbound)=>{
        const copy=JSON.parse(JSON.stringify(row)) as XrayInbound;
        // Compare the form's defaults equally on both sides. Opening the drawer
        // must not turn omitted optional fields into a listener migration.
        copy.decryption ??= 'none'; copy.ssCipher ??= '2022-blake3-aes-128-gcm';
        copy.ssPassword ??= ''; copy.ssNetwork ??= 'tcp,udp';
        copy.socksAuthMode ??= 'noauth'; copy.socksUsername ??= ''; copy.socksPassword ??= '';
        copy.dokodemoAddress ??= '1.1.1.1'; copy.dokodemoPort ??= 53;
        copy.fallbacks ??= [];
        copy.streamSettings.tcpSettings ??= {headerType:'none'};
        copy.streamSettings.wsSettings ??= {path:'/stream',host:''};
        copy.streamSettings.grpcSettings ??= {serviceName:`${copy.protocol || 'vless'}-grpc`,multiMode:true};
        copy.streamSettings.sockopt ??= {tcpFastOpen:true,tproxy:'off',mark:255,acceptProxyProtocol:0};
        copy.advanced ??= {tag:copy.tag,listen:copy.listen,sockopt:copy.streamSettings.sockopt};
        copy.advanced.sockopt ??= copy.streamSettings.sockopt;
        if(copy.streamSettings?.network==='ws' && copy.streamSettings.wsSettings){
          const ws=copy.streamSettings.wsSettings as Partial<NonNullable<typeof copy.streamSettings.wsSettings>>;
          delete ws.path;delete ws.host;delete ws.earlyData;
        }
        if(copy.streamSettings?.security==='tls' && copy.streamSettings.tlsSettings){
          const tls=copy.streamSettings.tlsSettings as Partial<NonNullable<typeof copy.streamSettings.tlsSettings>>;
          delete tls.minVersion;delete tls.maxVersion;delete tls.alpn;delete tls.rejectUnknownSni;
        }
        if(copy.streamSettings?.security==='reality' && copy.streamSettings.realitySettings){
          const reality=copy.streamSettings.realitySettings as Partial<NonNullable<typeof copy.streamSettings.realitySettings>>;
          delete reality.dest;delete reality.serverNames;
        }
        const stable=(value:any):any=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().filter(key=>value[key]!==undefined).map(key=>[key,stable(value[key])])):value;
        return JSON.stringify(stable(Object.fromEntries(Object.entries(copy).filter(([key])=>!['tunnelId','enable','sniffing','healthStatus','healthMessage','hasPendingChanges','updatedAt'].includes(key)))));
      };
      const added=rows.filter(row=>!this.liveBaseline.some(original=>original.id===row.id));
      const removed=this.liveBaseline.filter(original=>!rows.some(row=>row.id===original.id));
      if(added.length || removed.length){
        if(!this.liveRevision)throw new Error('Load installed Xray listeners before applying changes.');
        if(rows.some(row=>{
          const original=this.liveBaseline.find(item=>item.id===row.id);
          return original && (this.inboundToJson(row)!==this.inboundToJson(original) || row.enable!==original.enable || (row.tunnelId || '')!==(original.tunnelId || '') || row.remark!==original.remark || row.serverId!==original.serverId);
        }))throw new Error('Apply existing listener edits separately before adding or deleting listeners.');
        const host=this.liveBaseline[0]?.serverId;
        if(added.some(row=>row.serverId!==host))throw new Error('Create listeners on the server currently connected to this panel.');
        if(added.some(row=>!!row.tunnelId))throw new Error('Create the listener first, then configure its tunnel forwarding.');
        const result=await liveRpc<{success:boolean;message:string}>('applyCustomXrayInbounds',[{create:added.map(row=>({config:JSON.parse(this.inboundToJson(row)),remark:row.remark,enable:row.enable})),delete:removed.map(row=>row.id)},this.liveRevision]);
        await this.listInbounds();
        return result;
      }
      const unsupportedEdits=rows.filter(row=>{
        const original=this.liveBaseline.find(item=>item.id===row.id);
        return !original || fixed(row)!==fixed(original);
      });
      if(unsupportedEdits.length){
        const details=unsupportedEdits.map(row=>{
          const original=this.liveBaseline.find(item=>item.id===row.id);
          if(!original)return `${row.remark}: listener is missing from the installed inventory`;
          const fields=this.diffInbound(original,row).changedFields.map(field=>field.label);
          return `${row.remark}: ${fields.length?fields.join(', '):'configuration differs from the installed listener'}`;
        });
        throw new Error(`Existing listener migration requires a separate operation. ${details.join('; ')}. Restore these edits before applying activation or supported listener settings.`);
      }
      if(!this.liveRevision)throw new Error('Load installed Xray listeners before applying changes.');
      const result=await liveRpc<{success:boolean;message:string}>('applyXraySniffing',[rows.map(row=>({id:row.id,tunnelId:row.tunnelId || '',enable:row.enable,sniffing:row.sniffing || {enabled:false},...(row.streamSettings.network==='ws'?{wsPath:row.streamSettings.wsSettings?.path || '/',wsHost:row.streamSettings.wsSettings?.host || '',wsEarlyData:!!row.streamSettings.wsSettings?.earlyData}:{}),...(row.streamSettings.security==='tls'?{tlsOptions:{minVersion:row.streamSettings.tlsSettings?.minVersion || '1.2',maxVersion:row.streamSettings.tlsSettings?.maxVersion || '1.3',alpn:row.streamSettings.tlsSettings?.alpn || [],rejectUnknownSni:!!row.streamSettings.tlsSettings?.rejectUnknownSni}}:{}),...(row.streamSettings.security==='reality'?{realityOptions:{target:row.streamSettings.realitySettings?.dest || '',serverNames:row.streamSettings.realitySettings?.serverNames || []}}:{})})),this.liveRevision]);
      await this.listInbounds();
      return result;
    }
    // In production, this hits: POST /api/xray/inbounds/apply
    // Checks firewall rules, reloads Xray core daemon with rollback safety.
    const targetList = inboundsToApply || this.inbounds;
    this.inbounds = targetList.map(ib => ({
      ...ib,
      hasPendingChanges: false,
      healthStatus: ib.enable ? 'healthy' : 'disabled',
      healthMessage: ib.enable ? 'Running on port ' + ib.port : 'Disabled'
    }));
    this.saveToStorage();

    return {
      success: true,
      message: 'Core daemon configuration reloaded successfully. Health check validated.'
    };
  }

  // =========================================================================
  // CONFIG DIFF CALCULATION
  // =========================================================================

  public diffInbound(original: XrayInbound, modified: XrayInbound): XrayConfigDiff {
    const changedFields: XrayConfigDiffField[] = [];

    if (original.remark !== modified.remark) {
      changedFields.push({ section: 'General', field: 'remark', label: 'Remark', oldValue: original.remark, newValue: modified.remark });
    }
    if (original.port !== modified.port) {
      changedFields.push({ section: 'General', field: 'port', label: 'Listen Port', oldValue: String(original.port), newValue: String(modified.port) });
    }
    if (original.protocol !== modified.protocol) {
      changedFields.push({ section: 'Protocol', field: 'protocol', label: 'Protocol Type', oldValue: original.protocol.toUpperCase(), newValue: modified.protocol.toUpperCase() });
    }
    const origNet = original.streamSettings?.network || 'tcp';
    const modNet = modified.streamSettings?.network || 'tcp';
    if (origNet !== modNet) {
      changedFields.push({ section: 'Transport', field: 'network', label: 'Transport Layer', oldValue: origNet.toUpperCase(), newValue: modNet.toUpperCase() });
    }
    const origSec = original.streamSettings?.security || 'none';
    const modSec = modified.streamSettings?.security || 'none';
    if (origSec !== modSec) {
      changedFields.push({ section: 'Security', field: 'security', label: 'Security Mode', oldValue: origSec.toUpperCase(), newValue: modSec.toUpperCase() });
    }
    if (original.enable !== modified.enable) {
      changedFields.push({ section: 'General', field: 'enable', label: 'State', oldValue: original.enable ? 'Enabled' : 'Disabled', newValue: modified.enable ? 'Enabled' : 'Disabled' });
    }
    if (original.clients.length !== modified.clients.length) {
      changedFields.push({ section: 'Clients', field: 'clientsCount', label: 'Client Count', oldValue: `${original.clients.length} clients`, newValue: `${modified.clients.length} clients` });
    }

    return {
      inboundId: modified.id,
      remark: modified.remark,
      changedFields,
      originalJson: this.inboundToJson(original),
      newJson: this.inboundToJson(modified)
    };
  }

  // =========================================================================
  // VALIDATION ENGINE
  // =========================================================================

  public validateInbound(inbound: Partial<XrayInbound>, existingInbounds: XrayInbound[] = this.inbounds): XrayValidationResult {
    const errors: XrayValidationResult['errors'] = [];

    // General
    if (!inbound.remark || !inbound.remark.trim()) {
      errors.push({ section: 'general', field: 'remark', message: 'Remark name is required.', level: 'error' });
    }

    const portNum = Number(inbound.port);
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      errors.push({ section: 'general', field: 'port', message: 'Port must be between 1 and 65535.', level: 'error' });
    } else {
      // Conflict check
      const conflict = existingInbounds.find(i => i.id !== inbound.id && i.port === portNum && (i.serverId === inbound.serverId || inbound.serverId === 'all'));
      if (conflict) {
        errors.push({ 
          section: 'general', 
          field: 'port', 
          message: `Port ${portNum} is already allocated to inbound "${conflict.remark}". Port conflict will crash Xray.`, 
          level: 'error' 
        });
      }
    }

    // Protocol & Transport & Security matrix
    if (inbound.protocol && inbound.streamSettings?.network && inbound.streamSettings?.security) {
      const validity = checkCombinationValidity(
        inbound.protocol, 
        inbound.streamSettings.network, 
        inbound.streamSettings.security
      );
      if (!validity.valid && validity.reason) {
        errors.push({ section: 'protocol', field: 'combination', message: validity.reason, level: 'error' });
      }
    }

    // Protocol Specific
    const emptyManagedListener=typeof window!=='undefined' && liveServerDetected() && !inbound.clients?.length;
    if ((inbound.protocol === 'vless' || inbound.protocol === 'vmess') && !emptyManagedListener) {
      if (!inbound.clients || inbound.clients.length === 0) {
        errors.push({ section: 'clients', field: 'clients', message: 'At least one client with a valid UUID must be configured.', level: 'error' });
      } else {
        inbound.clients.forEach((c, idx) => {
          if (!c.uuid || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.uuid)) {
            errors.push({ section: 'clients', field: `clients[${idx}].uuid`, message: `Client #${idx + 1} (${c.email || 'unnamed'}) has an invalid UUID.`, level: 'error' });
          }
        });
      }
    }

    if (inbound.protocol === 'trojan' && !emptyManagedListener) {
      if (!inbound.clients || inbound.clients.length === 0) {
        errors.push({ section: 'clients', field: 'clients', message: 'Trojan requires at least one client password.', level: 'error' });
      } else {
        inbound.clients.forEach((c, idx) => {
          if (!c.password || c.password.trim().length < 6) {
            errors.push({ section: 'clients', field: `clients[${idx}].password`, message: `Client #${idx + 1} password must be at least 6 characters.`, level: 'error' });
          }
        });
      }
    }

    if (inbound.protocol === 'shadowsocks') {
      const cipher=inbound.ssCipher||'2022-blake3-aes-128-gcm';
      const size=cipher==='2022-blake3-aes-128-gcm'?16:cipher==='2022-blake3-aes-256-gcm'?32:0;
      if(typeof window!=='undefined'&&liveServerDetected()&&(!size||inbound.ssNetwork!=='tcp,udp')){
        errors.push({section:'protocol',field:'ssCipher',message:'Managed Shadowsocks requires AES-128/256 2022 with TCP + UDP.',level:'error'});
      }
      let validKey=false;
      if(size&&inbound.ssPassword){
        try{const raw=atob(inbound.ssPassword);validKey=raw.length===size&&btoa(raw)===inbound.ssPassword;}catch{}
      }
      if (size?!validKey:!inbound.ssPassword || inbound.ssPassword.trim().length < 6) {
        errors.push({ section: 'protocol', field: 'ssPassword', message: 'Shadowsocks password or 2022-PSK key is required.', level: 'error' });
      }
    }

    if ((inbound.protocol === 'socks' && inbound.socksAuthMode === 'password') || inbound.protocol === 'http') {
      const accounts=inbound.protocol === 'http' ? inbound.httpAccounts || [] : [{user:inbound.socksUsername,pass:inbound.socksPassword}];
      if ((inbound.protocol === 'socks' && !accounts.length) || accounts.some(account=>!account.user?.trim() || !account.pass || account.user.length>255 || account.pass.length>255)) {
        errors.push({section:'protocol',field:'accounts',message:'Proxy accounts require a username and password (maximum 255 characters).',level:'error'});
      }
    }
    if (inbound.protocol === 'dokodemo-door' && (!inbound.dokodemoAddress || !/^[A-Za-z0-9_.:-]{1,253}$/.test(inbound.dokodemoAddress) || !Number.isInteger(inbound.dokodemoPort) || inbound.dokodemoPort!<1 || inbound.dokodemoPort!>65535)) {
      errors.push({section:'protocol',field:'dokodemoAddress',message:'A forwarding target and port between 1 and 65535 are required.',level:'error'});
    }
    // Transport specifics
    const net = inbound.streamSettings?.network;
    if (net === 'ws') {
      const ws = inbound.streamSettings?.wsSettings;
      if (!ws?.path || !ws.path.startsWith('/')) {
        errors.push({ section: 'transport', field: 'ws.path', message: 'WebSocket path must start with a forward slash (e.g. /stream).', level: 'error' });
      }
    } else if (net === 'grpc') {
      const grpc = inbound.streamSettings?.grpcSettings;
      if (!grpc?.serviceName || !grpc.serviceName.trim()) {
        errors.push({ section: 'transport', field: 'grpc.serviceName', message: 'gRPC Service Name is required.', level: 'error' });
      }
    }

    // Security specifics
    const sec = inbound.streamSettings?.security;
    if (sec === 'reality') {
      const r = inbound.streamSettings?.realitySettings;
      if (!r?.dest || !r.dest.includes(':')) {
        errors.push({ section: 'security', field: 'reality.dest', message: 'REALITY Dest must be in "host:port" format (e.g. gateway.icloud.com:443).', level: 'error' });
      }
      if (!r?.serverNames || r.serverNames.length === 0 || !r.serverNames[0]) {
        errors.push({ section: 'security', field: 'reality.serverNames', message: 'At least one Camouflage Server Name (SNI) is required for REALITY.', level: 'error' });
      }
      if (!r?.publicKey || !r.publicKey.trim()) {
        errors.push({ section: 'security', field: 'reality.publicKey', message: 'REALITY Public Key is required.', level: 'error' });
      }
    } else if (sec === 'tls') {
      const t = inbound.streamSettings?.tlsSettings;
      if (!t?.serverName || !t.serverName.trim()) {
        errors.push({ section: 'security', field: 'tls.serverName', message: 'TLS Server Name (SNI) is required.', level: 'error' });
      }
    }

    return {
      isValid: errors.filter(e => e.level === 'error').length === 0,
      errors
    };
  }

  // =========================================================================
  // JSON SERIALIZATION & PARSING (ROUND-TRIP SAFETY)
  // =========================================================================

  public inboundToJson(inbound: XrayInbound): string {
    const rawXrayInbound: Record<string, unknown> = {
      tag: inbound.tag || `inbound-${inbound.protocol}-${inbound.port}`,
      port: inbound.port,
      listen: inbound.listen || '0.0.0.0',
      protocol: inbound.protocol,
      settings: this.buildProtocolSettings(inbound),
      streamSettings: this.buildStreamSettings(inbound),
      sniffing: inbound.sniffing?.enabled ? {
        enabled: true,
        destOverride: inbound.sniffing.destOverride,
        metadataOnly: inbound.sniffing.metadataOnly,
        routeOnly: inbound.sniffing.routeOnly
      } : undefined
    };

    if (inbound.fallbacks && inbound.fallbacks.length > 0) {
      if(!['vless','trojan'].includes(inbound.protocol))throw new Error('Fallbacks require a VLESS or Trojan listener.');
      (rawXrayInbound.settings as Record<string,unknown>).fallbacks = inbound.fallbacks.map(fb => ({
        name: fb.name || undefined,
        alpn: fb.alpn || undefined,
        path: fb.path || undefined,
        dest: fb.dest,
        xver: fb.xver
      }));
    }

    // Preserve any arbitrary unknown valid Xray fields
    if (inbound.advanced?.unknownFields) {
      Object.assign(rawXrayInbound, inbound.advanced.unknownFields);
    }

    return JSON.stringify(rawXrayInbound, null, 2);
  }

  private buildProtocolSettings(inbound: XrayInbound): Record<string, unknown> {
    switch (inbound.protocol) {
      case 'vless':
        return {
          clients: inbound.clients.map(c => ({
            id: c.uuid,
            flow: c.flow || undefined,
            email: c.email || undefined
          })),
          decryption: inbound.decryption || 'none'
        };

      case 'vmess':
        return {
          clients: inbound.clients.map(c => ({
            id: c.uuid,
            alterId: c.alterId || 0,
            security: c.security || 'auto',
            email: c.email || undefined
          }))
        };

      case 'trojan':
        return {
          clients: inbound.clients.map(c => ({
            password: c.password,
            email: c.email || undefined
          }))
        };

      case 'shadowsocks':
        return {
          method: inbound.ssCipher || '2022-blake3-aes-128-gcm',
          password: inbound.ssPassword || '',
          network: inbound.ssNetwork || 'tcp,udp'
        };

      case 'socks':
        return {
          auth: inbound.socksAuthMode || 'noauth',
          accounts: inbound.socksAuthMode === 'password' ? [{ user: inbound.socksUsername || '', pass: inbound.socksPassword || '' }] : [],
          udp: true
        };

      case 'http':
        return {
          accounts: inbound.httpAccounts || []
        };

      case 'dokodemo-door':
        return {
          address: inbound.dokodemoAddress || '127.0.0.1',
          port: inbound.dokodemoPort || 53,
          network: inbound.dokodemoNetwork || 'tcp,udp',
          timeout: inbound.dokodemoTimeout || 300,
          followRedirect: inbound.dokodemoFollowRedirect || false
        };

      default:
        return {};
    }
  }

  private buildStreamSettings(inbound: XrayInbound): Record<string, unknown> {
    const s = inbound.streamSettings;
    const stream: Record<string, unknown> = {
      network: s.network,
      security: s.security
    };

    if (s.network === 'tcp' && s.tcpSettings?.headerType === 'http') {
      stream.tcpSettings = {
        header: {
          type: 'http',
          request: {
            path: s.tcpSettings.httpPath || ['/'],
            headers: {
              Host: s.tcpSettings.httpHost || ['example.com']
            }
          }
        }
      };
    }

    if (s.network === 'ws' && s.wsSettings) {
      stream.wsSettings = {
        path: s.wsSettings.path,
        headers: s.wsSettings.host ? { Host: s.wsSettings.host } : undefined
      };
    }

    if (s.network === 'grpc' && s.grpcSettings) {
      stream.grpcSettings = {
        serviceName: s.grpcSettings.serviceName,
        multiMode: s.grpcSettings.multiMode || false
      };
    }

    if (s.network === 'httpupgrade' && s.httpupgradeSettings) {
      stream.httpupgradeSettings = {
        path: s.httpupgradeSettings.path,
        host: s.httpupgradeSettings.host
      };
    }

    if (s.network === 'xhttp' && s.xhttpSettings) {
      stream.xhttpSettings = {
        path: s.xhttpSettings.path,
        host: s.xhttpSettings.host,
        mode: s.xhttpSettings.mode
      };
    }

    if (s.network === 'mkcp' && s.mkcpSettings) {
      stream.kcpSettings = {
        mtu: s.mkcpSettings.mtu,
        tti: s.mkcpSettings.tti,
        uplinkCapacity: s.mkcpSettings.uplinkCapacity,
        downlinkCapacity: s.mkcpSettings.downlinkCapacity,
        congestion: s.mkcpSettings.congestion,
        header: {
          type: s.mkcpSettings.headerType
        },
        seed: s.mkcpSettings.seed || undefined
      };
    }

    // Security
    if (s.security === 'tls' && s.tlsSettings) {
      stream.tlsSettings = {
        serverName: s.tlsSettings.serverName,
        alpn: s.tlsSettings.alpn,
        minVersion: s.tlsSettings.minVersion,
        maxVersion: s.tlsSettings.maxVersion,
        rejectUnknownSni: s.tlsSettings.rejectUnknownSni
      };
    } else if (s.security === 'reality' && s.realitySettings) {
      stream.realitySettings = {
        show: s.realitySettings.show,
        dest: s.realitySettings.dest,
        serverNames: s.realitySettings.serverNames,
        privateKey: s.realitySettings.privateKey,
        shortIds: s.realitySettings.shortIds,
        fingerprint: s.realitySettings.fingerprint,
        spiderX: s.realitySettings.spiderX
      };
    }

    if (s.sockopt) {
      stream.sockopt = {
        tcpFastOpen: s.sockopt.tcpFastOpen,
        mark: s.sockopt.mark,
        tproxy: s.sockopt.tproxy !== 'off' ? s.sockopt.tproxy : undefined,
        acceptProxyProtocol: s.sockopt.acceptProxyProtocol > 0
      };
    }

    return stream;
  }

  public parseInboundJson(jsonStr: string, fallbackServerId = 'srv-de-01'): { inbound: Partial<XrayInbound> | null; error?: string } {
    try {
      const parsed = JSON.parse(jsonStr);
      if (!parsed || typeof parsed !== 'object') {
        return { inbound: null, error: 'Input must be a valid JSON object.' };
      }

      const protocol = parsed.protocol as XrayProtocolType;
      const port = Number(parsed.port) || 443;
      const tag = parsed.tag || `inbound-${protocol}-${port}`;
      const stream = parsed.streamSettings || {};
      const network = (stream.network || 'tcp') as XrayTransportType;
      const security = (stream.security || 'none') as XraySecurityType;

      const clients: XrayClient[] = [];
      if (parsed.settings?.clients && Array.isArray(parsed.settings.clients)) {
        parsed.settings.clients.forEach((c: any, i: number) => {
          clients.push({
            id: `c-import-${Date.now()}-${i}`,
            email: c.email || `imported-${i + 1}@sorna.local`,
            uuid: c.id,
            password: c.password,
            flow: c.flow || '',
            enable: true,
            expiryTime: 0,
            totalGB: 0
          });
        });
      }

      const inbound: Partial<XrayInbound> = {
        remark: parsed.tag || `Imported ${protocol.toUpperCase()} ${port}`,
        serverId: fallbackServerId,
        port,
        listen: parsed.listen || '0.0.0.0',
        tag,
        protocol,
        source: 'imported',
        decryption: parsed.settings?.decryption || 'none',
        ssCipher: parsed.settings?.method,
        ssPassword: parsed.settings?.password,
        ssNetwork: parsed.settings?.network,
        socksAuthMode: parsed.settings?.auth || 'noauth',
        socksUsername: protocol === 'socks' ? parsed.settings?.accounts?.[0]?.user || '' : '',
        socksPassword: protocol === 'socks' ? parsed.settings?.accounts?.[0]?.pass || '' : '',
        httpAccounts: protocol === 'http' ? parsed.settings?.accounts || [] : undefined,
        dokodemoAddress: protocol === 'dokodemo-door' ? parsed.settings?.address : undefined,
        dokodemoPort: protocol === 'dokodemo-door' ? parsed.settings?.port : undefined,
        dokodemoNetwork: protocol === 'dokodemo-door' ? parsed.settings?.network : undefined,
        dokodemoTimeout: protocol === 'dokodemo-door' ? parsed.settings?.timeout : undefined,
        dokodemoFollowRedirect: protocol === 'dokodemo-door' ? parsed.settings?.followRedirect : undefined,
        clients,
        streamSettings: {
          network,
          security,
          tcpSettings: stream.tcpSettings,
          wsSettings: stream.wsSettings ? {
            path: stream.wsSettings.path || '/stream',
            host: stream.wsSettings.host || stream.wsSettings.headers?.Host || '',
            earlyData: Number(new URL(stream.wsSettings.path || '/', 'https://sorna.invalid').searchParams.get('ed') || 0)>0
          } : undefined,
          grpcSettings: stream.grpcSettings,
          tlsSettings: stream.tlsSettings ? {
            serverName: stream.tlsSettings.serverName || '',
            certificateSource: 'acme',
            alpn: stream.tlsSettings.alpn || (network==='ws'?['http/1.1']:['h2','http/1.1']),
            minVersion: stream.tlsSettings.minVersion || '1.2',
            maxVersion: stream.tlsSettings.maxVersion || '1.3',
            rejectUnknownSni: !!stream.tlsSettings.rejectUnknownSni
          } : undefined,
          realitySettings: stream.realitySettings ? {
            show: !!stream.realitySettings.show,
            dest: stream.realitySettings.target || stream.realitySettings.dest || '',
            serverNames: Array.isArray(stream.realitySettings.serverNames) ? stream.realitySettings.serverNames : [],
            privateKey: stream.realitySettings.privateKey || '',
            publicKey: '',
            shortIds: Array.isArray(stream.realitySettings.shortIds) ? stream.realitySettings.shortIds : [],
            fingerprint: stream.realitySettings.fingerprint || 'chrome',
            spiderX: stream.realitySettings.spiderX || '/'
          } : undefined
        },
        sniffing: {
          enabled: !!parsed.sniffing?.enabled,
          destOverride: parsed.sniffing?.destOverride || ['http', 'tls'],
          metadataOnly: !!parsed.sniffing?.metadataOnly,
          routeOnly: !!parsed.sniffing?.routeOnly
        },
        fallbacks: Array.isArray(parsed.settings?.fallbacks || parsed.fallbacks) ? (parsed.settings?.fallbacks || parsed.fallbacks).map((fb: any, idx: number) => ({
          id: `fb-${idx}`,
          name: fb.name,
          dest: String(fb.dest),
          alpn: fb.alpn,
          path: fb.path,
          xver: fb.xver || 0
        })) : []
      };

      return { inbound };
    } catch (e: any) {
      return { inbound: null, error: e.message || 'Malformed JSON syntax.' };
    }
  }

  // =========================================================================
  // CRYPTOGRAPHIC GENERATORS
  // =========================================================================

  public generateUUID(): string {
    return secureUuid();
  }

  public generateShadowsocksKey(cipher='2022-blake3-aes-128-gcm'):string {
    const size=cipher==='2022-blake3-aes-128-gcm'?16:['2022-blake3-aes-256-gcm','2022-blake3-chacha20-poly1305'].includes(cipher)?32:0;
    if(!size)return this.generatePassword();
    if(typeof crypto==='undefined'||!crypto.getRandomValues)throw Error('Secure key generation is unavailable');
    const bytes=crypto.getRandomValues(new Uint8Array(size));
    return btoa(String.fromCharCode(...bytes));
  }

  public generatePassword(length = 18): string {
    return securePassword(length);
  }

  public generateShortId(): string {
    return secureShortId();
  }

  public generateRealityKeys(): { privateKey: string; publicKey: string } {
    const keys=nacl.box.keyPair();
    const toBase64Url = (arr: Uint8Array) => btoa(String.fromCharCode(...arr)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    return {
      privateKey: toBase64Url(keys.secretKey),
      publicKey: toBase64Url(keys.publicKey)
    };
  }

  public generateRandomPort(existingPorts: number[]): number {
    let port = 0;
    let attempts = 0;
    do {
      port = Math.floor(Math.random() * (65000 - 10000 + 1)) + 10000;
      attempts++;
    } while (existingPorts.includes(port) && attempts < 100);
    return port;
  }

  public createDefaultInbound(protocol: XrayProtocolType, serverId = 'srv-de-01'): XrayInbound {
    const randomPort = this.generateRandomPort(this.inbounds.map(i => i.port));
    const now = new Date().toISOString();

    const base: XrayInbound = {
      id: `inbound-${protocol}-${Date.now()}`,
      serverId,
      remark: `New ${protocol.toUpperCase()} Inbound`,
      enable: true,
      source: 'custom',
      healthStatus: 'pending-apply',
      listen: '0.0.0.0',
      port: randomPort,
      tag: `inbound-${protocol}-${randomPort}`,
      protocol,
      clients: [],
      streamSettings: {
        network: 'tcp',
        security: 'none',
        tcpSettings: { headerType: 'none' },
        sockopt: {
          tcpFastOpen: true,
          tproxy: 'off',
          mark: 255,
          acceptProxyProtocol: 0
        }
      },
      sniffing: {
        enabled: true,
        destOverride: ['http', 'tls', 'quic'],
        metadataOnly: false,
        routeOnly: false
      },
      fallbacks: [],
      limits: {
        trafficLimitGB: 0,
        trafficUsedGB: 0,
        expiresAt: null,
        resetSchedule: 'never',
        policySource: 'sorna-client-policy-override'
      },
      advanced: {
        tag: `inbound-${protocol}-${randomPort}`,
        listen: '0.0.0.0',
        sockopt: {
          tcpFastOpen: true,
          tproxy: 'off',
          mark: 255,
          acceptProxyProtocol: 0
        }
      },
      createdAt: now,
      updatedAt: now,
      hasPendingChanges: true
    };

    // Protocol presets
    if (protocol === 'vless') {
      const keys = this.generateRealityKeys();
      base.streamSettings.network = 'tcp';
      base.streamSettings.security = 'reality';
      base.streamSettings.realitySettings = {
        show: false,
        dest: 'gateway.icloud.com:443',
        serverNames: ['gateway.icloud.com', 'icloud.com'],
        privateKey: keys.privateKey,
        publicKey: keys.publicKey,
        shortIds: [this.generateShortId()],
        fingerprint: 'chrome',
        spiderX: '/'
      };
      base.clients = [{
        id: `c-${Date.now()}`,
        email: 'user1@sorna.local',
        uuid: this.generateUUID(),
        flow: 'xtls-rprx-vision',
        enable: true,
        expiryTime: 0,
        totalGB: 0
      }];
    } else if (protocol === 'trojan') {
      base.streamSettings.network = 'tcp';
      base.streamSettings.security = 'tls';
      base.streamSettings.tlsSettings = {
        serverName: 'de.sorna-infra.net',
        certificateSource: 'acme',
        alpn: ['h2', 'http/1.1'],
        minVersion: '1.2',
        maxVersion: '1.3',
        rejectUnknownSni: true
      };
      base.clients = [{
        id: `c-${Date.now()}`,
        email: 'user1@sorna.local',
        password: this.generatePassword(),
        enable: true,
        expiryTime: 0,
        totalGB: 0
      }];
    } else if (protocol === 'vmess') {
      base.streamSettings.network = 'ws';
      base.streamSettings.security = 'tls';
      base.streamSettings.wsSettings = {
        path: '/vmess-stream',
        host: 'de.sorna-infra.net'
      };
      base.streamSettings.tlsSettings = {
        serverName: 'de.sorna-infra.net',
        certificateSource: 'acme',
        alpn: ['http/1.1'],
        minVersion: '1.2',
        maxVersion: '1.3',
        rejectUnknownSni: false
      };
      base.clients = [{
        id: `c-${Date.now()}`,
        email: 'user1@sorna.local',
        uuid: this.generateUUID(),
        alterId: 0,
        security: 'auto',
        enable: true,
        expiryTime: 0,
        totalGB: 0
      }];
    } else if (protocol === 'shadowsocks') {
      base.ssCipher = '2022-blake3-aes-128-gcm';
      base.ssPassword = this.generateShadowsocksKey(base.ssCipher);
      base.ssNetwork = 'tcp,udp';
      base.streamSettings.network = 'tcp';
      base.streamSettings.security = 'none';
    } else if (protocol === 'socks') {
      base.socksAuthMode = 'noauth';
      base.streamSettings.network = 'tcp';
      base.streamSettings.security = 'none';
    } else if (protocol === 'http') {
      base.streamSettings.network = 'tcp';
      base.streamSettings.security = 'none';
      base.httpAccounts = [{ user: 'admin', pass: this.generatePassword() }];
    } else if (protocol === 'dokodemo-door') {
      base.dokodemoAddress = '1.1.1.1';
      base.dokodemoPort = 53;
      base.dokodemoNetwork = 'tcp,udp';
      base.streamSettings.network = 'tcp';
      base.streamSettings.security = 'none';
    }

    return base;
  }

  // =========================================================================
  // TEMPLATES
  // =========================================================================

  public getTemplates(): XrayInboundTemplate[] {
    return [...this.templates];
  }

  public listTemplates(): XrayInboundTemplate[] {
    return [...this.templates];
  }

  public deleteCustomTemplate(id: string): void {
    this.templates = this.templates.filter(t => t.id !== id);
  }

  public instantiateTemplate(tpl: XrayInboundTemplate, serverId: string): XrayInbound {
    const base = this.createDefaultInbound(tpl.protocol, serverId);
    const blueprint = tpl.inboundBlueprint || tpl.inboundConfig || {};
    const existingPorts = this.inbounds.map(i => i.port);
    const randomPort = this.generateRandomPort(existingPorts);

    return {
      ...base,
      ...blueprint,
      id: `inbound-${tpl.protocol}-${Date.now()}`,
      serverId,
      remark: blueprint.remark || tpl.name,
      port: blueprint.port && blueprint.port > 0 ? blueprint.port : randomPort,
      tag: `inbound-${tpl.protocol}-${randomPort}`,
      source: 'custom',
      healthStatus: 'pending-apply',
      clients: base.clients,
      streamSettings: {
        ...base.streamSettings,
        ...(blueprint.streamSettings || {})
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  public saveAsTemplate(inbound: XrayInbound, name: string, description: string): XrayInboundTemplate {
    const sec = inbound.streamSettings?.security || 'none';
    const net = inbound.streamSettings?.network || 'tcp';
    const blueprintData = {
      ...JSON.parse(JSON.stringify(inbound)),
      remark: name,
      port: 0 // port to be generated on use
    };
    const tmpl: XrayInboundTemplate = {
      id: `tmpl-custom-${Date.now()}`,
      name,
      description,
      category: sec === 'reality' ? 'reality' : 'cdn',
      protocol: inbound.protocol,
      transport: net,
      security: sec,
      inboundBlueprint: blueprintData,
      inboundConfig: blueprintData,
      isBuiltIn: false
    };

    this.templates.push(tmpl);
    return tmpl;
  }

  // =========================================================================
  // MULTI-INBOUND CLIENT SYNCHRONIZATION & CONFIG GENERATOR
  // =========================================================================

  /**
   * Synchronize a Sorna VPNClient across all targeted Xray inbounds.
   * Ensures the client is created or updated in inbound.clients with matching
   * credentials (UUID for VLESS/VMess, Password for Trojan/Shadowsocks).
   */
  public syncClientToInbounds(client: VPNClient, targetInboundTags?: string[]): void {
    const isClientActive = client.status === 'ACTIVE';
    const clientExpiryMs = client.expiresAt ? new Date(client.expiresAt).getTime() : 0;
    const clientQuota = client.trafficLimitGb || 0;
    const clientEmail = client.email || `${client.name.toLowerCase().replace(/[^a-z0-9]/g, '')}@sorna.local`;
    
    // Determine allowed inbound tags: if explicit target tags given, use them;
    // Otherwise match against client.protocols array.
    const allowedTags = targetInboundTags && targetInboundTags.length > 0
      ? targetInboundTags
      : (client.inboundTags && client.inboundTags.length > 0
          ? client.inboundTags
          : this.inbounds
              .filter(ib => {
                const protoUpper = ib.protocol.toUpperCase();
                return (client.protocols || []).some(p => {
                  const pUp = p.toUpperCase();
                  return pUp.includes(protoUpper) || (pUp.includes('VLESS') && protoUpper === 'VLESS') || (pUp.includes('TROJAN') && protoUpper === 'TROJAN') || (pUp.includes('VMESS') && protoUpper === 'VMESS') || (pUp.includes('SHADOWSOCKS') && protoUpper === 'SHADOWSOCKS');
                });
              })
              .map(ib => ib.tag)
        );

    let changed = false;

    this.inbounds.forEach(inbound => {
      const isTargeted = allowedTags.includes(inbound.tag);
      const existingClientIdx = inbound.clients.findIndex(
        c => c.id === client.id || c.email === clientEmail || c.uuid === client.uuid || (client.trojanPassword && c.password === client.trojanPassword)
      );

      if (isTargeted) {
        // Prepare password or uuid for this protocol
        const trojanPass = client.trojanPassword || client.uuid || `tr_${client.id}`;
        const ssPass = client.ssPassword || inbound.ssPassword || client.uuid;

        if (existingClientIdx !== -1) {
          // Update existing client record inside this inbound
          inbound.clients[existingClientIdx] = {
            ...inbound.clients[existingClientIdx],
            id: client.id,
            email: clientEmail,
            uuid: inbound.protocol === 'vless' || inbound.protocol === 'vmess' ? client.uuid : undefined,
            password: inbound.protocol === 'trojan' ? trojanPass : (inbound.protocol === 'shadowsocks' ? ssPass : undefined),
            enable: isClientActive,
            expiryTime: clientExpiryMs,
            totalGB: clientQuota,
            deviceLimit: client.maxDevices || 2
          };
        } else {
          // Insert new client into this inbound
          inbound.clients.push({
            id: client.id,
            email: clientEmail,
            uuid: inbound.protocol === 'vless' || inbound.protocol === 'vmess' ? client.uuid : undefined,
            password: inbound.protocol === 'trojan' ? trojanPass : (inbound.protocol === 'shadowsocks' ? ssPass : undefined),
            flow: inbound.protocol === 'vless' && inbound.streamSettings.security === 'reality' ? 'xtls-rprx-vision' : '',
            enable: isClientActive,
            expiryTime: clientExpiryMs,
            totalGB: clientQuota,
            deviceLimit: client.maxDevices || 2,
            upBytes: 0,
            downBytes: 0
          });
        }
        changed = true;
      } else {
        // If client was previously in this inbound but now untargeted, remove them
        if (existingClientIdx !== -1) {
          inbound.clients.splice(existingClientIdx, 1);
          changed = true;
        }
      }
    });

    if (changed) {
      this.saveToStorage();
    }
  }

  /**
   * Remove a client from all Xray inbounds.
   */
  public removeClientFromAllInbounds(clientIdOrUuid: string): void {
    let changed = false;
    this.inbounds.forEach(inbound => {
      const initialLen = inbound.clients.length;
      inbound.clients = inbound.clients.filter(c => c.id !== clientIdOrUuid && c.uuid !== clientIdOrUuid);
      if (inbound.clients.length !== initialLen) {
        changed = true;
      }
    });
    if (changed) {
      this.saveToStorage();
    }
  }

  /**
   * Reset traffic counter for a client in all inbounds.
   */
  public resetClientTrafficInAllInbounds(clientIdOrUuid: string): void {
    let changed = false;
    this.inbounds.forEach(inbound => {
      inbound.clients.forEach(c => {
        if (c.id === clientIdOrUuid || c.uuid === clientIdOrUuid) {
          c.upBytes = 0;
          c.downBytes = 0;
          changed = true;
        }
      });
    });
    if (changed) {
      this.saveToStorage();
    }
  }

  /**
   * Generates exact client configuration link URIs for every inbound the client is registered to.
   */
  public generateClientInboundLinks(client: VPNClient, hostName = 'de.sorna-infra.net'): {
    id: string;
    tag: string;
    remark: string;
    protocol: string;
    port: number;
    network: string;
    security: string;
    uri: string;
  }[] {
    const results: {
      id: string;
      tag: string;
      remark: string;
      protocol: string;
      port: number;
      network: string;
      security: string;
      uri: string;
    }[] = [];

    const clientEmail = client.email || `${client.name.toLowerCase().replace(/[^a-z0-9]/g, '')}@sorna.local`;
    const allowedTags = client.inboundTags || [];

    this.inbounds.forEach(ib => {
      const hasClient = ib.clients.some(c => c.id === client.id || c.email === clientEmail || c.uuid === client.uuid);
      const isTagMatching = allowedTags.length > 0 ? allowedTags.includes(ib.tag) : true;
      const isProtocolMatching = (client.protocols || []).some(p => p.toUpperCase().includes(ib.protocol.toUpperCase()));

      if (hasClient || isTagMatching || isProtocolMatching) {
        const net = ib.streamSettings.network || 'tcp';
        const sec = ib.streamSettings.security || 'none';
        const port = ib.port;
        const cleanName = encodeURIComponent(`${client.name} | ${ib.remark || ib.tag}`);
        let uri = '';

        if (ib.protocol === 'vless') {
          if (sec === 'reality') {
            const pbk = ib.streamSettings.realitySettings?.publicKey || 'v2Bw1hHk_W2y7_R5nLp8j9K3qZ1x0c7v8b4n2m1k0L4=';
            const sni = ib.streamSettings.realitySettings?.serverNames?.[0] || 'gateway.icloud.com';
            const shortId = ib.streamSettings.realitySettings?.shortIds?.[0] || 'a1b2c3d4e5f60718';
            const spx = encodeURIComponent(ib.streamSettings.realitySettings?.spiderX || '/');
            const fp = ib.streamSettings.realitySettings?.fingerprint || 'chrome';
            uri = `vless://${client.uuid}@${hostName}:${port}?type=${net}&security=reality&pbk=${pbk}&fp=${fp}&sni=${sni}&sid=${shortId}&spx=${spx}&flow=xtls-rprx-vision#${cleanName}`;
          } else if (sec === 'tls') {
            const sni = ib.streamSettings.tlsSettings?.serverName || hostName;
            const path = encodeURIComponent(ib.streamSettings.wsSettings?.path || '/vless-stream');
            const host = ib.streamSettings.wsSettings?.host || sni;
            uri = `vless://${client.uuid}@${hostName}:${port}?type=${net}&security=tls&path=${path}&host=${host}&sni=${sni}#${cleanName}`;
          } else {
            uri = `vless://${client.uuid}@${hostName}:${port}?type=${net}&security=none#${cleanName}`;
          }
        } else if (ib.protocol === 'trojan') {
          const pass = client.trojanPassword || client.uuid;
          const sni = ib.streamSettings.tlsSettings?.serverName || hostName;
          uri = `trojan://${pass}@${hostName}:${port}?security=tls&sni=${sni}&type=${net}#${cleanName}`;
        } else if (ib.protocol === 'vmess') {
          const vmessObj = {
            v: '2',
            ps: `${client.name} | ${ib.remark || ib.tag}`,
            add: hostName,
            port: port,
            id: client.uuid,
            aid: 0,
            scy: 'auto',
            net: net,
            type: 'none',
            host: ib.streamSettings.wsSettings?.host || hostName,
            path: ib.streamSettings.wsSettings?.path || '/vmess-stream',
            tls: sec === 'tls' ? 'tls' : 'none',
            sni: ib.streamSettings.tlsSettings?.serverName || hostName
          };
          uri = `vmess://${btoa(JSON.stringify(vmessObj))}`;
        } else if (ib.protocol === 'shadowsocks') {
          const cipher = ib.ssCipher || '2022-blake3-aes-128-gcm';
          const pass = client.ssPassword || ib.ssPassword || 'f9k2J1L8m5P0q7X4y3Z1v8B2n4M6k8L0=';
          const auth = btoa(`${cipher}:${pass}`);
          uri = `ss://${auth}@${hostName}:${port}#${cleanName}`;
        }

        if (uri) {
          results.push({
            id: ib.id,
            tag: ib.tag,
            remark: ib.remark,
            protocol: ib.protocol.toUpperCase(),
            port: ib.port,
            network: net.toUpperCase(),
            security: sec.toUpperCase(),
            uri
          });
        }
      }
    });

    return results;
  }

  /**
   * Generates universal multi-inbound subscription content formatted in Base64
   */
  public generateUniversalSubscriptionContent(client: VPNClient, hostName = 'de.sorna-infra.net'): string {
    const links = this.generateClientInboundLinks(client, hostName);
    const plainList = links.map(l => l.uri).join('\n');
    return btoa(plainList);
  }
}

export const xrayInboundService = new XrayInboundService();

