import {generateWireguardKeyPair,generateWireguardPresharedKey} from './wireguardKeys';
import { WireguardConfig, WireguardPeer, WireguardInboundListener, WireguardActiveSession, SshDaemonConfig, SshUserAccount, SshActiveSession, SshInboundListener } from '../types/wireguardAndSsh';

import {isLiveServer,liveServerDetected} from './liveMode';
import {liveRpc} from './liveRpc';
import {checkedWireguardProfile} from './profileExport';
const EMPTY_WG:WireguardConfig={interfaceName:'',enabled:false,listenPort:0,privateKey:'',publicKey:'',addressIpv4:'',addressIpv6:'',mtu:0,dns:'',postUp:'',postDown:'',endpointHost:'',kernelModuleLoaded:false,inboundListeners:[],peers:[],activeSessions:[]};
const EMPTY_SSH:SshDaemonConfig={enabled:false,dropbearPort:0,opensshPort:0,badvpnPort:0,badvpnEnabled:false,badvpnMaxConnections:0,wsProxyPort:0,wsProxyEnabled:false,tlsProxyPort:0,tlsProxyEnabled:false,passwordAuth:false,pubkeyAuth:false,banner:'',maxSessionsPerUser:0,inboundListeners:[],users:[],activeSessions:[]};
const WG_STORAGE_KEY = 'sorna_wireguard_config_v1';
const SSH_STORAGE_KEY = 'sorna_ssh_config_v1';

const DEFAULT_WG_CONFIG: WireguardConfig = {
  interfaceName: 'wg0',
  enabled: true,
  listenPort: 51820,
  privateKey: 'yLn7K8wX9P+mZ4Q1R2S3T4U5V6W7X8Y9Z0a1b2c3d4E=',
  publicKey: 'mP3R5T7V9X1Z3B5D7F9H1J3L5N7P9R1T3V5X7Z9B1D3=',
  addressIpv4: '10.66.66.1/24',
  addressIpv6: 'fd42:42:42::1/64',
  mtu: 1280,
  dns: '1.1.1.1, 8.8.8.8',
  postUp: 'iptables -A FORWARD -i wg0 -j ACCEPT; iptables -t nat -A POSTROUTING -o eth0 -j MASQUERADE; ip6tables -A FORWARD -i wg0 -j ACCEPT; ip6tables -t nat -A POSTROUTING -o eth0 -j MASQUERADE',
  postDown: 'iptables -D FORWARD -i wg0 -j ACCEPT; iptables -t nat -D POSTROUTING -o eth0 -j MASQUERADE; ip6tables -D FORWARD -i wg0 -j ACCEPT; ip6tables -t nat -D POSTROUTING -o eth0 -j MASQUERADE',
  endpointHost: 'de.sorna-infra.net',
  kernelModuleLoaded: true,
  inboundListeners: [
    {
      id: 'wg-inbound-kernel',
      tag: 'inbound-wg-kernel',
      interfaceName: 'wg0',
      protocol: 'wireguard-kernel',
      name: 'Standard Kernel WireGuard (wg0)',
      listenPort: 51820,
      listenIp: '0.0.0.0',
      enable: true,
      addressIpv4: '10.66.66.1/24',
      addressIpv6: 'fd42:42:42::1/64',
      mtu: 1280,
      dns: '1.1.1.1, 8.8.8.8',
      privateKey: 'yLn7K8wX9P+mZ4Q1R2S3T4U5V6W7X8Y9Z0a1b2c3d4E=',
      publicKey: 'mP3R5T7V9X1Z3B5D7F9H1J3L5N7P9R1T3V5X7Z9B1D3=',
      endpointHost: 'de.sorna-infra.net',
      postUp: 'iptables -A FORWARD -i wg0 -j ACCEPT; iptables -t nat -A POSTROUTING -o eth0 -j MASQUERADE',
      postDown: 'iptables -D FORWARD -i wg0 -j ACCEPT; iptables -t nat -D POSTROUTING -o eth0 -j MASQUERADE',
      description: 'High-speed Linux kernel module (wireguard.ko) daemon with in-kernel routing and direct UDP transport.'
    },
    {
      id: 'wg-inbound-amnezia',
      tag: 'inbound-awg-obfs',
      interfaceName: 'awg0',
      protocol: 'amnezia-wg',
      name: 'AmneziaWG Obfuscated (Anti-DPI)',
      listenPort: 51822,
      listenIp: '0.0.0.0',
      enable: true,
      addressIpv4: '10.77.77.1/24',
      addressIpv6: 'fd42:77:77::1/64',
      mtu: 1360,
      dns: '1.1.1.1, 8.8.8.8',
      privateKey: 'kLn8L9wY0Q+nZ5R2S3T4U5V6W7X8Y9Z0a1b2c3d4F=',
      publicKey: 'nP4S6U8W0Y2A4C6E8G0I2K4M6O8Q0S2U4W6Y8A0C2E4=',
      endpointHost: 'de.sorna-infra.net',
      postUp: 'iptables -A FORWARD -i awg0 -j ACCEPT; iptables -t nat -A POSTROUTING -o eth0 -j MASQUERADE',
      postDown: 'iptables -D FORWARD -i awg0 -j ACCEPT; iptables -t nat -D POSTROUTING -o eth0 -j MASQUERADE',
      description: 'AmneziaWG protocol with randomized junk packets (Jc/Jmin/Jmax) and custom magic headers to evade DPI blocking in Iran.',
      obfuscation: {
        enabled: true,
        type: 'amnezia',
        jc: 4,
        jmin: 40,
        jmax: 70,
        s1: 15,
        s2: 45,
        h1: '1',
        h2: '2',
        h3: '3',
        h4: '4'
      }
    },
    {
      id: 'wg-inbound-warp',
      tag: 'inbound-wg-warp',
      interfaceName: 'wg-warp',
      protocol: 'wireguard-warp',
      name: 'Cloudflare WARP Anycast Dual-Stack',
      listenPort: 51821,
      listenIp: '0.0.0.0',
      enable: true,
      addressIpv4: '10.88.88.1/24',
      addressIpv6: 'fd42:88:88::1/64',
      mtu: 1280,
      dns: '1.1.1.1, 1.0.0.1',
      privateKey: 'zMn9M0xZ1R+oA6S3T4U5V6W7X8Y9Z0a1b2c3d4G=',
      publicKey: 'oQ5T7V9X1Z3B5D7F9H1J3L5N7P9R1T3V5X7Z9B1D3F5=',
      endpointHost: 'de.sorna-infra.net',
      postUp: 'iptables -A FORWARD -i wg-warp -j ACCEPT; iptables -t nat -A POSTROUTING -o eth0 -j MASQUERADE',
      postDown: 'iptables -D FORWARD -i wg-warp -j ACCEPT; iptables -t nat -D POSTROUTING -o eth0 -j MASQUERADE',
      description: 'Forwarding tunnel connected upstream to Cloudflare WARP Anycast edge routing network for streaming & unlock.'
    }
  ],
  peers: [
    {
      id: 'peer-1',
      name: 'client-sina-iphone',
      inboundTag: 'inbound-wg-kernel',
      allowedIps: '10.66.66.2/32, fd42:42:42::2/128',
      publicKey: 'kF7V9X1Z3B5D7F9H1J3L5N7P9R1T3V5X7Z9B1D3F5H7=',
      privateKey: 'aB1C2D3E4F5G6H7I8J9K0L1M2N3O4P5Q6R7S8T9U0V1=',
      presharedKey: 'pS4k9L2mZ8vB1c3X5n7M9qR2tY4wE6uI8oP0aS3dF5g=',
      persistentKeepalive: 25,
      enabled: true,
      createdAt: '2026-09-01T10:00:00Z',
      lastHandshake: '1 min ago',
      transferRx: '1.42 GB',
      transferTx: '240.8 MB'
    },
    {
      id: 'peer-2',
      name: 'client-office-macbook',
      inboundTag: 'inbound-awg-obfs',
      allowedIps: '10.77.77.2/32, fd42:77:77::2/128',
      publicKey: 'wT2Y4U6I8O0P1A3S5D7F9G1H3J5K7L9Z1X3C5V7B9N1=',
      privateKey: 'zX9C8V7B6N5M4A3S2D1F0G9H8J7K6L5Z4X3C2V1B0N9=',
      presharedKey: '',
      persistentKeepalive: 25,
      enabled: true,
      createdAt: '2026-09-05T14:30:00Z',
      lastHandshake: '4 mins ago',
      transferRx: '4.85 GB',
      transferTx: '710.2 MB'
    },
    {
      id: 'peer-3',
      name: 'client-home-openwrt',
      inboundTag: 'inbound-wg-kernel',
      allowedIps: '10.66.66.4/32, fd42:42:42::4/128',
      publicKey: 'qA1Z2W3S4E5D6R7F8T9G0Y1H2U3J4I5K6O7L8P9Z0X1=',
      privateKey: 'mK9J8H7G6F5D4S3A2Z1X0C9V8B7N6M5L4K3J2H1G0F9=',
      presharedKey: 'kL9P8O7I6U5Y4T3R2E1W0Q9A8S7D6F5G4H3J2K1L0Z9=',
      persistentKeepalive: 25,
      enabled: true,
      createdAt: '2026-09-10T08:15:00Z',
      lastHandshake: 'Just now',
      transferRx: '12.18 GB',
      transferTx: '3.45 GB'
    }
  ],
  activeSessions: [
    {
      id: 'wg-sess-1',
      peerId: 'peer-1',
      peerName: 'client-sina-iphone',
      allowedIp: '10.66.66.2/32',
      endpoint: '151.242.18.94:54210',
      latestHandshake: '38 seconds ago',
      transferRx: '1.42 GB',
      transferTx: '240.8 MB',
      pingMs: 24,
      inboundTag: 'inbound-wg-kernel',
      status: 'active'
    },
    {
      id: 'wg-sess-2',
      peerId: 'peer-3',
      peerName: 'client-home-openwrt',
      allowedIp: '10.66.66.4/32',
      endpoint: '2.144.60.11:61902',
      latestHandshake: '12 seconds ago',
      transferRx: '12.18 GB',
      transferTx: '3.45 GB',
      pingMs: 31,
      inboundTag: 'inbound-wg-kernel',
      status: 'active'
    }
  ]
};

const DEFAULT_SSH_CONFIG: SshDaemonConfig = {
  enabled: true,
  dropbearPort: 2222,
  opensshPort: 22,
  badvpnPort: 7300,
  badvpnEnabled: true,
  badvpnMaxConnections: 512,
  wsProxyPort: 8080,
  wsProxyEnabled: true,
  wsPath: '/ssh-ws',
  tlsProxyPort: 4443,
  tlsProxyEnabled: true,
  tlsSni: 'de.sorna-infra.net',
  passwordAuth: true,
  pubkeyAuth: true,
  banner: '⚡ Sorna Secure Tunnel | Dropbear SSH & BadVPN UDPGW Active (High-Speed VOIP/UDP Ready)',
  maxSessionsPerUser: 2,
  inboundListeners: [
    {
      id: 'ssh-inbound-dropbear',
      tag: 'inbound-ssh-dropbear',
      protocol: 'ssh-direct',
      name: 'Dropbear Direct SSH',
      listen: '0.0.0.0',
      port: 2222,
      enable: true,
      transport: 'tcp',
      cipherSuites: ['chacha20-poly1305@openssh.com', 'aes128-ctr', 'aes256-ctr'],
      banner: 'Sorna Dropbear Direct Listener',
      description: 'High-performance lightweight Dropbear daemon for low-latency direct proxying.'
    },
    {
      id: 'ssh-inbound-openssh',
      tag: 'inbound-ssh-openssh',
      protocol: 'ssh-direct',
      name: 'OpenSSH Standard Listener',
      listen: '0.0.0.0',
      port: 22,
      enable: true,
      transport: 'tcp',
      cipherSuites: ['chacha20-poly1305@openssh.com', 'aes256-gcm@openssh.com'],
      banner: 'Sorna Linux OpenSSH Listener',
      description: 'Standard system OpenSSH daemon with multi-factor & PAM authentication.'
    },
    {
      id: 'ssh-inbound-ws',
      tag: 'inbound-ssh-ws',
      protocol: 'ssh-ws',
      name: 'WebSocket CDN Proxy',
      listen: '0.0.0.0',
      port: 8080,
      enable: true,
      transport: 'ws',
      path: '/ssh-ws',
      description: 'HTTP WebSocket reverse-proxy layer allowing SSH tunneling over Cloudflare CDN.'
    },
    {
      id: 'ssh-inbound-tls',
      tag: 'inbound-ssh-tls',
      protocol: 'ssh-tls',
      name: 'TLS / Stunnel Wrapper',
      listen: '0.0.0.0',
      port: 4443,
      enable: true,
      transport: 'tls',
      sni: 'de.sorna-infra.net',
      description: 'Encrypted TLS tunnel wrapper protecting SSH payloads from DPI inspection.'
    },
    {
      id: 'ssh-inbound-badvpn',
      tag: 'inbound-badvpn-udpgw',
      protocol: 'badvpn-udpgw',
      name: 'BadVPN UDPGW Forwarder',
      listen: '127.0.0.1',
      port: 7300,
      enable: true,
      transport: 'udp',
      description: 'UDP Gateway forwarder enabling low-ping VoIP calls, Discord, and online gaming.'
    }
  ],
  users: [
    {
      id: 'usr-1',
      username: 'sorna_vip',
      password: 'P@ssw0rd99!',
      expiresAt: '2026-10-15',
      maxLogins: 2,
      enabled: true,
      trafficUsedGb: 18.4,
      trafficLimitGb: 50,
      createdAt: '2026-09-01'
    },
    {
      id: 'usr-2',
      username: 'gamer_pro',
      password: 'GameVpn#2026',
      expiresAt: '2026-09-30',
      maxLogins: 1,
      enabled: true,
      trafficUsedGb: 6.2,
      trafficLimitGb: 30,
      createdAt: '2026-09-08'
    },
    {
      id: 'usr-3',
      username: 'test_demo',
      password: 'SornaUser123',
      expiresAt: '2026-09-20',
      maxLogins: 1,
      enabled: true,
      trafficUsedGb: 1.15,
      trafficLimitGb: 10,
      createdAt: '2026-09-12'
    }
  ],
  activeSessions: [
    {
      id: 'sess-1',
      username: 'sorna_vip',
      clientIp: '151.242.18.94',
      connectedAt: '42 mins ago',
      pid: 28412,
      port: 2222
    },
    {
      id: 'sess-2',
      username: 'gamer_pro',
      clientIp: '5.200.14.78',
      connectedAt: '18 mins ago (UDPGW Active)',
      pid: 29104,
      port: 7300
    }
  ]
};

class WireguardAndSshService {
  private wgConfig: WireguardConfig = { ...DEFAULT_WG_CONFIG };
  private sshConfig: SshDaemonConfig = { ...DEFAULT_SSH_CONFIG };

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage() {
    try {
      const rawWg = localStorage.getItem(WG_STORAGE_KEY);
      if (rawWg) {
        const parsed = JSON.parse(rawWg);
        if (!parsed.inboundListeners || !Array.isArray(parsed.inboundListeners) || parsed.inboundListeners.length === 0) {
          parsed.inboundListeners = [...DEFAULT_WG_CONFIG.inboundListeners];
        }
        if (!parsed.activeSessions) {
          parsed.activeSessions = [...(DEFAULT_WG_CONFIG.activeSessions || [])];
        }
        this.wgConfig = parsed;
      } else {
        this.wgConfig = { ...DEFAULT_WG_CONFIG };
        this.saveWg();
      }
    } catch {
      this.wgConfig = { ...DEFAULT_WG_CONFIG };
    }

    try {
      const rawSsh = localStorage.getItem(SSH_STORAGE_KEY);
      if (rawSsh) {
        const parsed = JSON.parse(rawSsh);
        if (!parsed.inboundListeners || !Array.isArray(parsed.inboundListeners) || parsed.inboundListeners.length === 0) {
          parsed.inboundListeners = [...DEFAULT_SSH_CONFIG.inboundListeners];
        }
        this.sshConfig = parsed;
      } else {
        this.sshConfig = { ...DEFAULT_SSH_CONFIG };
        this.saveSsh();
      }
    } catch {
      this.sshConfig = { ...DEFAULT_SSH_CONFIG };
    }
  }

  private saveWg() {
    if(liveServerDetected())return;
    try {
      localStorage.setItem(WG_STORAGE_KEY, JSON.stringify(this.wgConfig));
    } catch (e) {
      console.error('Failed to save WireGuard config', e);
    }
  }

  private saveSsh() {
    if(liveServerDetected())return;
    try {
      localStorage.setItem(SSH_STORAGE_KEY, JSON.stringify(this.sshConfig));
    } catch (e) {
      console.error('Failed to save SSH config', e);
    }
  }

  // =========================================================================
  // WIREGUARD INBOUND LISTENERS (BASE PROTOCOL ARCHITECTURE)
  // =========================================================================
  public getWgInbounds(): WireguardInboundListener[] {
    return [...(this.getWgConfig().inboundListeners || [])];
  }

  public addWgInbound(inbound: Omit<WireguardInboundListener, 'id'>): WireguardInboundListener {
    const newInbound: WireguardInboundListener = {
      ...inbound,
      id: `wg-inbound-${Date.now().toString(36)}`
    };
    this.wgConfig.inboundListeners = [...(this.wgConfig.inboundListeners || []), newInbound];
    this.saveWg();
    return newInbound;
  }

  public updateWgInbound(id: string, updated: Partial<WireguardInboundListener>): void {
    this.wgConfig.inboundListeners = (this.wgConfig.inboundListeners || []).map(ib => 
      ib.id === id ? { ...ib, ...updated } : ib
    );
    this.saveWg();
  }

  public deleteWgInbound(id: string): void {
    this.wgConfig.inboundListeners = (this.wgConfig.inboundListeners || []).filter(ib => ib.id !== id);
    this.saveWg();
  }

  public toggleWgInbound(id: string): void {
    this.wgConfig.inboundListeners = (this.wgConfig.inboundListeners || []).map(ib => 
      ib.id === id ? { ...ib, enable: !ib.enable } : ib
    );
    this.saveWg();
  }

  public async setInstalledInboundEnabled(id:string,enabled:boolean):Promise<WireguardConfig>{
    if(await isLiveServer()){
      if(id!=='wireguard')throw Error('The selected listener is not the installed WireGuard interface');
      await liveRpc('toggleProtocol',['wireguard',enabled]);
      return this.loadWgConfig();
    }
    const inbound=this.getWgInbounds().find(item=>item.id===id);
    if(inbound?.enable!==enabled)this.toggleWgInbound(id);
    return this.getWgConfig();
  }

  // =========================================================================
  // WIREGUARD PEERS & INTERFACES
  // =========================================================================
  public getWgConfig(): WireguardConfig {
    if(liveServerDetected() && !this.wgLiveLoaded)return {...EMPTY_WG};
    return { ...this.wgConfig };
  }
  private wgLiveLoaded=false;
  public async loadWgConfig():Promise<WireguardConfig>{
    if(await isLiveServer()){
      const result=await liveRpc<WireguardConfig>('getWireguardConfig');
      this.wgConfig=Array.isArray(result)?{...EMPTY_WG}:result;
      this.wgLiveLoaded=true;
    }
    return this.getWgConfig();
  }

  public updateWgConfig(updated: Partial<WireguardConfig>): WireguardConfig {
    this.wgConfig = { ...this.wgConfig, ...updated };
    this.saveWg();
    return this.getWgConfig();
  }

  public async applyWgInterface(updated: Partial<WireguardConfig>): Promise<WireguardConfig> {
    if (await isLiveServer()) {
      if (!this.wgLiveLoaded) await this.loadWgConfig();
      for (const [key,value] of Object.entries(updated)) {
        if (!['mtu','listenPort','endpointHost','dns'].includes(key) && value !== this.wgConfig[key as keyof WireguardConfig]) throw new Error('Address and hook changes require a WireGuard migration');
      }
      const portChanged=updated.listenPort!==undefined && updated.listenPort!==this.wgConfig.listenPort;
      const mtuChanged=updated.mtu!==undefined && updated.mtu!==this.wgConfig.mtu;
      const endpointChanged=updated.endpointHost!==undefined && updated.endpointHost!==this.wgConfig.endpointHost;
      const dnsChanged=updated.dns!==undefined && updated.dns!==this.wgConfig.dns;
      if([portChanged,mtuChanged,endpointChanged,dnsChanged].filter(Boolean).length>1)throw new Error('Apply port, MTU, endpoint and DNS changes separately');
      if(dnsChanged)await liveRpc('setWireguardDns',[updated.dns]);
      else if(endpointChanged)await liveRpc('setWireguardEndpoint',[updated.endpointHost]);
      else if(portChanged || mtuChanged)await liveRpc(portChanged?'setWireguardPort':'setWireguardMtu',[portChanged?updated.listenPort:updated.mtu]);
      return this.loadWgConfig();
    }
    return this.updateWgConfig(updated);
  }

  public generateKeyPair(): { privateKey: string; publicKey: string } {
    return generateWireguardKeyPair();
  }

  public async rotateInstalledServerKey():Promise<WireguardConfig>{
    if(await isLiveServer()){
      await liveRpc('rotateWireguardServerKey',[]);
      return this.loadWgConfig();
    }
    return this.updateWgConfig(this.generateKeyPair());
  }

  public generatePresharedKey(): string {
    return generateWireguardPresharedKey();
  }

  public getNextPeerIp(inboundTag?: string): string {
    const inbounds = this.getWgInbounds();
    const targetInbound = inbounds.find(i => i.tag === inboundTag) || inbounds[0];
    const prefixMatch = targetInbound ? targetInbound.addressIpv4.match(/(\d+\.\d+\.\d+)\./) : null;
    const prefix = prefixMatch ? prefixMatch[1] : '10.66.66';

    const peers = this.wgConfig.peers;
    const usedIps = peers.map(p => {
      const reg = new RegExp(`${prefix.replace(/\./g, '\\.')}\\.(\\d+)`);
      const match = p.allowedIps.match(reg);
      return match ? parseInt(match[1], 10) : 1;
    });
    const max = Math.max(1, ...usedIps);
    return `${prefix}.${max + 1}/32`;
  }

  public addPeer(peerData: Omit<WireguardPeer, 'id' | 'createdAt' | 'transferRx' | 'transferTx'>): WireguardPeer {
    const newPeer: WireguardPeer = {
      ...peerData,
      id: `peer-${Date.now()}`,
      createdAt: new Date().toISOString(),
      transferRx: '0 KB',
      transferTx: '0 KB',
      lastHandshake: 'Never'
    };
    this.wgConfig.peers = [...this.wgConfig.peers, newPeer];
    this.saveWg();
    return newPeer;
  }

  public async createInstalledPeer(request:{name:string;inboundTag:string;allowedIps:string;keepalive:number;mtu:number;usePresharedKey:boolean}):Promise<WireguardPeer>{
    if(request.inboundTag!=='wireguard')throw Error('Select the installed WireGuard listener');
    const client=await liveRpc<{id:string}>('createClient',[{name:request.name,protocols:['wireguard'],assignedServerIds:['main'],wgAllowedIps:request.allowedIps,wgPersistentKeepalive:request.keepalive,wgClientMtu:request.mtu,wgUsePresharedKey:request.usePresharedKey}]);
    const config=await this.loadWgConfig();
    const peer=config.peers.find(item=>item.id===client.id);
    if(!peer)throw Error('Account was created; refresh peer inventory before retrying');
    return peer;
  }

  public async setPeerEnabled(id:string,enabled:boolean):Promise<WireguardConfig>{
    if(await isLiveServer()){
      const peer=this.wgConfig.peers.find(item=>item.id===id);
      if(!peer?.clientRevision)throw Error('Refresh the installed peer inventory first');
      await liveRpc('setWireguardPeerEnabled',[id,enabled,peer.clientRevision]);
      return this.loadWgConfig();
    }
    this.updatePeer(id,{enabled});return this.getWgConfig();
  }

  public updatePeer(id: string, updated: Partial<WireguardPeer>): void {
    this.wgConfig.peers = this.wgConfig.peers.map(p => p.id === id ? { ...p, ...updated } : p);
    this.saveWg();
  }

  public async applyInstalledPeer(id:string,changes:{name?:string;allowedIps?:string;keepalive?:number;clientMtu?:number;rotateKeys?:boolean;usePresharedKey?:boolean}):Promise<WireguardConfig>{
    const peer=this.wgConfig.peers.find(item=>item.id===id);
    if(!peer?.clientRevision)throw Error('Refresh the installed peer inventory first');
    await liveRpc('updateWireguardPeer',[id,changes,peer.clientRevision]);
    return this.loadWgConfig();
  }

  public deletePeer(id: string): void {
    this.wgConfig.peers = this.wgConfig.peers.filter(p => p.id !== id);
    this.saveWg();
  }

  public async deleteInstalledPeer(id:string):Promise<WireguardConfig>{
    if(await isLiveServer()){
      const peer=this.wgConfig.peers.find(item=>item.id===id);
      if(!peer?.clientRevision)throw Error('Refresh the installed peer inventory first');
      await liveRpc('deleteWireguardPeer',[id,peer.clientRevision]);
      return this.loadWgConfig();
    }
    this.deletePeer(id);return this.getWgConfig();
  }

  public getActiveWgSessions(): WireguardActiveSession[] {
    return this.wgConfig.activeSessions || [];
  }

  public killWgSession(sessionId: string): void {
    if (this.wgConfig.activeSessions) {
      this.wgConfig.activeSessions = this.wgConfig.activeSessions.filter(s => s.id !== sessionId);
      this.saveWg();
    }
  }

  public async disconnectInstalledPeer(sessionId:string):Promise<WireguardConfig>{
    if(await isLiveServer()){
      const session=this.wgConfig.activeSessions.find(item=>item.id===sessionId);
      if(!session?.peerId)throw Error('Refresh the current WireGuard sessions before disconnecting');
      return this.setPeerEnabled(session.peerId,false);
    }
    this.killWgSession(sessionId);return this.getWgConfig();
  }

  public generateClientConf(peer: WireguardPeer, serverEndpoint?: string, inboundTag?: string): string {
    if(liveServerDetected()) {
      if(!peer.clientConfig)throw new Error('No server-generated client configuration is available');
      return checkedWireguardProfile(peer.clientConfig);
    }
    const inbounds = this.getWgInbounds();
    const tag = inboundTag || peer.inboundTag || 'inbound-wg-kernel';
    const targetInbound = inbounds.find(i => i.tag === tag) || inbounds[0] || {
      endpointHost: this.wgConfig.endpointHost,
      listenPort: this.wgConfig.listenPort,
      publicKey: this.wgConfig.publicKey,
      dns: this.wgConfig.dns,
      mtu: this.wgConfig.mtu
    };

    const host = serverEndpoint ? serverEndpoint.split(':')[0] : targetInbound.endpointHost;
    const port = serverEndpoint && serverEndpoint.includes(':') ? serverEndpoint.split(':')[1] : targetInbound.listenPort;
    const endpoint = `${host}:${port}`;
    const pskLine = peer.presharedKey ? `PresharedKey = ${peer.presharedKey}\n` : '';

    return `[Interface]
PrivateKey = ${peer.privateKey}
Address = ${peer.allowedIps}
DNS = ${targetInbound.dns}
MTU = ${targetInbound.mtu}

[Peer]
PublicKey = ${targetInbound.publicKey}
${pskLine}Endpoint = ${endpoint}
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = ${peer.persistentKeepalive}
`;
  }

  public generateAmneziaConf(peer: WireguardPeer, serverEndpoint?: string): string {
    if(liveServerDetected())throw Error('AmneziaWG is not installed; use the actual WireGuard profile');
    const inbounds = this.getWgInbounds();
    const awgInbound = inbounds.find(i => i.protocol === 'amnezia-wg') || inbounds[0];
    const host = serverEndpoint ? serverEndpoint.split(':')[0] : (awgInbound?.endpointHost || this.wgConfig.endpointHost);
    const port = awgInbound?.listenPort || 51822;
    const pubKey = awgInbound?.publicKey || this.wgConfig.publicKey;
    const obfs = awgInbound?.obfuscation || { jc: 4, jmin: 40, jmax: 70, s1: 15, s2: 45, h1: '1', h2: '2', h3: '3', h4: '4' };

    const pskLine = peer.presharedKey ? `PresharedKey = ${peer.presharedKey}\n` : '';

    return `[Interface]
PrivateKey = ${peer.privateKey}
Address = ${peer.allowedIps}
DNS = ${awgInbound?.dns || '1.1.1.1, 8.8.8.8'}
MTU = ${awgInbound?.mtu || 1360}
Jc = ${obfs.jc ?? 4}
Jmin = ${obfs.jmin ?? 40}
Jmax = ${obfs.jmax ?? 70}
S1 = ${obfs.s1 ?? 15}
S2 = ${obfs.s2 ?? 45}
H1 = ${obfs.h1 ?? '1'}
H2 = ${obfs.h2 ?? '2'}
H3 = ${obfs.h3 ?? '3'}
H4 = ${obfs.h4 ?? '4'}

[Peer]
PublicKey = ${pubKey}
${pskLine}Endpoint = ${host}:${port}
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = ${peer.persistentKeepalive}
`;
  }

  public generateServerConf(inboundTag?: string): string {
    if(liveServerDetected()) {
      if(!this.wgConfig.serverConfig)throw new Error('No installed WireGuard configuration is available');
      return this.wgConfig.serverConfig;
    }
    const inbounds = this.getWgInbounds();
    const target = inbounds.find(i => i.tag === inboundTag) || inbounds[0];
    if (!target) return '# No WireGuard Inbound Configured';

    let conf = `[Interface]
# Inbound Tag: ${target.tag} (${target.name})
Address = ${target.addressIpv4}, ${target.addressIpv6}
ListenPort = ${target.listenPort}
PrivateKey = ${target.privateKey}
MTU = ${target.mtu}
PostUp = ${target.postUp || 'iptables -A FORWARD -i ' + target.interfaceName + ' -j ACCEPT; iptables -t nat -A POSTROUTING -o eth0 -j MASQUERADE'}
PostDown = ${target.postDown || 'iptables -D FORWARD -i ' + target.interfaceName + ' -j ACCEPT; iptables -t nat -D POSTROUTING -o eth0 -j MASQUERADE'}
SaveConfig = false

`;

    const tag = target.tag;
    const targetPeers = this.wgConfig.peers.filter(p => !p.inboundTag || p.inboundTag === tag);

    for (const peer of targetPeers) {
      if (!peer.enabled) continue;
      conf += `# Peer: ${peer.name}\n[Peer]\nPublicKey = ${peer.publicKey}\n`;
      if (peer.presharedKey) {
        conf += `PresharedKey = ${peer.presharedKey}\n`;
      }
      conf += `AllowedIPs = ${peer.allowedIps}\n\n`;
    }

    return conf;
  }

  // =========================================================================
  // SSH INBOUND LISTENERS (BASE PROTOCOL ARCHITECTURE)
  // =========================================================================
  public getSshInbounds(): SshInboundListener[] {
    return [...(this.getSshConfig().inboundListeners || [])];
  }

  public addSshInbound(inbound: Omit<SshInboundListener, 'id'>): SshInboundListener {
    const newInbound: SshInboundListener = {
      ...inbound,
      id: `ssh-inbound-${Date.now().toString(36)}`
    };
    this.sshConfig.inboundListeners = [...(this.sshConfig.inboundListeners || []), newInbound];
    this.saveSsh();
    return newInbound;
  }

  public updateSshInbound(id: string, updated: Partial<SshInboundListener>): void {
    this.sshConfig.inboundListeners = (this.sshConfig.inboundListeners || []).map(ib => 
      ib.id === id ? { ...ib, ...updated } : ib
    );
    this.saveSsh();
  }

  public deleteSshInbound(id: string): void {
    this.sshConfig.inboundListeners = (this.sshConfig.inboundListeners || []).filter(ib => ib.id !== id);
    this.saveSsh();
  }

  public toggleSshInbound(id: string): void {
    this.sshConfig.inboundListeners = (this.sshConfig.inboundListeners || []).map(ib => 
      ib.id === id ? { ...ib, enable: !ib.enable } : ib
    );
    this.saveSsh();
  }

  // =========================================================================
  // SSH USERS & SESSIONS
  // =========================================================================
  public getSshConfig(): SshDaemonConfig {
    if(liveServerDetected() && !this.sshLiveLoaded)return {...EMPTY_SSH};
    return { ...this.sshConfig };
  }
  private sshLiveLoaded=false;
  public async loadSshConfig():Promise<SshDaemonConfig>{
    if(await isLiveServer()){
      const result=await liveRpc<SshDaemonConfig>('getSshConfig');
      this.sshConfig=Array.isArray(result)?{...EMPTY_SSH}:result;
      this.sshLiveLoaded=true;
    }
    return this.getSshConfig();
  }

  public updateSshConfig(updated: Partial<SshDaemonConfig>): SshDaemonConfig {
    this.sshConfig = { ...this.sshConfig, ...updated };
    this.saveSsh();
    return this.getSshConfig();
  }

  public addUser(userData: Omit<SshUserAccount, 'id' | 'trafficUsedGb' | 'createdAt'>): SshUserAccount {
    const newUser: SshUserAccount = {
      ...userData,
      id: `usr-${Date.now()}`,
      trafficUsedGb: 0,
      createdAt: new Date().toISOString().split('T')[0]
    };
    this.sshConfig.users = [...this.sshConfig.users, newUser];
    this.saveSsh();
    return newUser;
  }

  public updateUser(id: string, updated: Partial<SshUserAccount>): void {
    this.sshConfig.users = this.sshConfig.users.map(u => u.id === id ? { ...u, ...updated } : u);
    this.saveSsh();
  }

  public deleteUser(id: string): void {
    this.sshConfig.users = this.sshConfig.users.filter(u => u.id !== id);
    this.saveSsh();
  }

  public killSession(sessionId: string): void {
    this.sshConfig.activeSessions = this.sshConfig.activeSessions.filter(s => s.id !== sessionId);
    this.saveSsh();
  }

  public generateSshPayload(serverHost: string, sniDomain?: string): {
    httpCustomPayload: string;
    napsternetvConfig: string;
    directCli: string;
  } {
    if(liveServerDetected())return {httpCustomPayload:'WebSocket SSH is not installed.',napsternetvConfig:'BadVPN/UDPGW payload generation is not supported by the installed OpenSSH service.',directCli:this.getSshInbounds().some(i=>i.protocol==='ssh-direct')?`ssh -l <username> -p ${this.getSshConfig().opensshPort} -D 1080 -N ${JSON.stringify(serverHost)}`:'Direct SSH is not installed. Use an SSH-over-TLS client.'};
    const host = serverHost || 'de.sorna-infra.net';
    const sni = sniDomain || host;
    const wsPort = this.sshConfig.wsProxyPort;
    const dropbearPort = this.sshConfig.dropbearPort;
    const badvpnPort = this.sshConfig.badvpnPort;

    return {
      httpCustomPayload: `GET / HTTP/1.1[crlf]Host: ${sni}[crlf]Upgrade: websocket[crlf]Connection: Upgrade[crlf]User-Agent: Mozilla/5.0[crlf][crlf]`,
      napsternetvConfig: `SSH WebSocket + BadVPN UDPGW\nServer: ${host}\nPort: ${wsPort}\nSSH Port: ${dropbearPort}\nUDPGW Port: ${badvpnPort}\nSNI: ${sni}`,
      directCli: `ssh <username>@${host} -p ${dropbearPort} -D 1080 -N`
    };
  }
}

export const wireguardAndSshService = new WireguardAndSshService();
