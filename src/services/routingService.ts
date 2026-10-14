// ============================================================================
// SORNA VPN â€” ADVANCED ROUTING ENGINE & XRAY COMPILATION SERVICE
// ============================================================================

import { 
  RoutingRule, 
  OutboundDefinition, 
  BalancerDefinition, 
  RouteSimulationRequest, 
  RouteSimulationResult, 
  RuleEvaluationStep, 
  RoutingValidationResult, 
  RoutingValidationIssue, 
  RoutingConfigDiff, 
  RoutingPreset 
} from '../types/routing';
import { INITIAL_ROUTES } from '../data/initialState';
import { liveServerDetected,isLiveServer } from './liveMode';
import { liveRpc } from './liveRpc';

const STORAGE_KEY_ACTIVE_RULES = 'sorna_routing_active_rules_v2';
const STORAGE_KEY_DRAFT_RULES = 'sorna_routing_draft_rules_v2';
const STORAGE_KEY_OUTBOUNDS = 'sorna_routing_outbounds_v2';
const STORAGE_KEY_BALANCERS = 'sorna_routing_balancers_v2';

// ---------------------------------------------------------------------------
// INITIAL SEED DATA
// ---------------------------------------------------------------------------

export const INITIAL_OUTBOUNDS: OutboundDefinition[] = [
  {
    id: 'out-direct',
    tag: 'direct',
    name: 'Direct Internet Egress (Freedom)',
    type: 'direct',
    protocol: 'freedom',
    enabled: true,
    health: 'static',
    latencyMs: 1,
    usedByRulesCount: 2,
    description: 'Bypasses VPN tunnel directly from the server network interface.'
  },
  {
    id: 'out-block',
    tag: 'block',
    name: 'Blackhole Drop / Reject',
    type: 'block',
    protocol: 'blackhole',
    enabled: true,
    health: 'static',
    latencyMs: 0,
    usedByRulesCount: 1,
    description: 'Silently discards packets or returns TCP RST for blocked domains/IPs.'
  },
  {
    id: 'out-srv-de',
    tag: 'outbound-de-frankfurt',
    name: 'DE-Frankfurt Exit Node',
    type: 'exit-server',
    protocol: 'vless',
    serverAddress: 'de.sorna-infra.net',
    serverPort: 443,
    targetServerId: 'srv-de-01',
    enabled: true,
    health: 'healthy',
    latencyMs: 38,
    usedByRulesCount: 1,
    description: 'Direct high-bandwidth egress through Frankfurt Tier-3 datacenter.'
  },
  {
    id: 'out-srv-us',
    tag: 'outbound-us-virginia',
    name: 'US-Virginia Streaming Exit',
    type: 'exit-server',
    protocol: 'trojan',
    serverAddress: 'us.sorna-infra.net',
    serverPort: 443,
    targetServerId: 'srv-us-02',
    enabled: true,
    health: 'healthy',
    latencyMs: 112,
    usedByRulesCount: 1,
    description: 'US East Coast streaming-optimized residential/ISP IP pool.'
  },
  {
    id: 'out-tun-ir-de',
    tag: 'outbound-relay-tunnel',
    name: 'IR-DE Encrypted Reverse Tunnel',
    type: 'tunnel',
    protocol: 'wireguard',
    targetTunnelId: 'tun-01',
    enabled: true,
    health: 'healthy',
    latencyMs: 44,
    usedByRulesCount: 1,
    description: 'Obfuscated duplex relay tunnel connecting domestic IR entry to DE exit.'
  },
  {
    id: 'out-wg-kernel',
    tag: 'outbound-wireguard-warp',
    name: 'Cloudflare WARP Egress',
    type: 'xray-outbound',
    protocol: 'wireguard',
    serverAddress: '162.159.192.1',
    serverPort: 2408,
    enabled: true,
    health: 'healthy',
    latencyMs: 22,
    usedByRulesCount: 0,
    description: 'Cloudflare dual-stack WARP+ peering tunnel for clean Google search IPs.'
  }
];

export const INITIAL_BALANCERS: BalancerDefinition[] = [
  {
    id: 'bal-eu-least-ping',
    tag: 'eu-latency-pool',
    name: 'EU Low-Latency Outbound Pool',
    strategy: 'leastPing',
    selector: ['outbound-de-frankfurt', 'outbound-relay-tunnel'],
    enabled: true,
    usedByRulesCount: 0,
    fallbackTag: 'outbound-de-frankfurt',
    description: 'Automatically picks the lowest latency European egress node for client traffic.',
    members: [
      {
        tag: 'outbound-de-frankfurt',
        name: 'DE-Frankfurt Exit Node',
        type: 'exit-server',
        health: 'healthy',
        latencyMs: 38,
        loadPercent: 42,
        weight: 10
      },
      {
        tag: 'outbound-relay-tunnel',
        name: 'IR-DE Relay Tunnel',
        type: 'tunnel',
        health: 'healthy',
        latencyMs: 44,
        loadPercent: 28,
        weight: 10
      }
    ]
  },
  {
    id: 'bal-general-rr',
    tag: 'general-round-robin',
    name: 'Global Multi-Exit Round Robin',
    strategy: 'roundRobin',
    selector: ['outbound-de-frankfurt', 'outbound-us-virginia'],
    enabled: true,
    usedByRulesCount: 0,
    fallbackTag: 'outbound-de-frankfurt',
    description: 'Evenly distributes general web sessions across all healthy exit datacenters.',
    members: [
      {
        tag: 'outbound-de-frankfurt',
        name: 'DE-Frankfurt Exit Node',
        type: 'exit-server',
        health: 'healthy',
        latencyMs: 38,
        loadPercent: 42,
        weight: 10
      },
      {
        tag: 'outbound-us-virginia',
        name: 'US-Virginia Streaming Exit',
        type: 'exit-server',
        health: 'healthy',
        latencyMs: 112,
        loadPercent: 35,
        weight: 10
      }
    ]
  }
];

export const INITIAL_STRUCTURED_RULES: RoutingRule[] = [
  {
    id: 'rule-01-iran-direct',
    priority: 10,
    name: 'Bypass Iranian Banking, Gov & Local CDNs',
    description: 'Ensures maximum domestic speed and prevents bank account fraud/security triggers.',
    enabled: true,
    status: 'active',
    conditions: {
      ips: ['geoip:ir', 'geoip:private'],
      domains: ['geosite:ir', 'suffix:.ir'],
      network: 'any'
    },
    action: 'DIRECT',
    targetOutboundTag: 'direct',
    destination: 'geoip:ir, geosite:ir',
    destType: 'country',
    source: 'All Clients',
    protocol: 'Any',
    createdAt: '2026-08-01',
    matchCount: 142850
  },
  {
    id: 'rule-02-adblock',
    priority: 20,
    name: 'Block Known Ad / Telemetry Trackers',
    description: 'System-wide DNS & HTTP adblocking filter (Google Analytics, AppsFlyer, DoubleClick).',
    enabled: true,
    status: 'active',
    conditions: {
      domains: ['geosite:category-ads-all', 'keyword:telemetry', 'keyword:doubleclick'],
      network: 'any'
    },
    action: 'BLOCK',
    targetOutboundTag: 'block',
    destination: 'geosite:category-ads-all',
    destType: 'domain',
    source: 'All Clients',
    protocol: 'Any',
    createdAt: '2026-08-01',
    matchCount: 48920
  },
  {
    id: 'rule-03-vip-tunnel',
    priority: 30,
    name: 'VIP Client Dedicated Germany Relay Tunnel',
    description: 'Routes senior team and VIP subscribers through the dedicated low-jitter tunnel.',
    enabled: true,
    status: 'active',
    conditions: {
      clientIds: ['cli-003'],
      network: 'tcp,udp'
    },
    action: 'TUNNEL',
    targetTunnelId: 'tun-01',
    targetOutboundTag: 'outbound-relay-tunnel',
    destination: 'All Foreign Traffic',
    destType: 'domain',
    source: 'Sorna VIP (cli-003)',
    protocol: 'Any',
    createdAt: '2026-08-10',
    matchCount: 92400
  },
  {
    id: 'rule-04-us-streaming',
    priority: 40,
    name: 'Route US Media & Streaming Services',
    description: 'Optimizes content geolocation for Netflix, HBO Max, Disney+, Hulu and Spotify.',
    enabled: true,
    status: 'active',
    conditions: {
      domains: ['geosite:netflix', 'geosite:spotify', 'geosite:disney', 'domain:hulu.com', 'domain:hbomax.com'],
      network: 'tcp,udp'
    },
    action: 'EXIT SERVER',
    targetServerId: 'srv-us-02',
    targetOutboundTag: 'outbound-us-virginia',
    destination: 'geosite:netflix,spotify,disney',
    destType: 'domain',
    source: 'All Clients',
    protocol: 'TCP/UDP',
    createdAt: '2026-08-05',
    matchCount: 31200
  },
  {
    id: 'rule-05-gaming-udp',
    priority: 50,
    name: 'Low-Jitter UDPGW for Gaming Ports',
    description: 'Routes dynamic gaming ports (Dota 2, CS2, Valorant, FIFA) through the BadVPN forwarder.',
    enabled: true,
    status: 'active',
    conditions: {
      port: '27000-27100,7000-8000',
      network: 'udp'
    },
    action: 'OUTBOUND',
    targetOutboundTag: 'outbound-de-frankfurt',
    destination: 'Port 27000-27100,7000-8000',
    destType: 'cidr',
    source: 'All Clients',
    protocol: 'UDP',
    createdAt: '2026-08-15',
    matchCount: 18450
  },
  {
    id: 'rule-06-catchall-vpn',
    priority: 100,
    name: 'Default Encrypted Egress (EU Primary)',
    description: 'Catch-all rule routing all unrestricted foreign internet traffic.',
    enabled: true,
    status: 'active',
    conditions: {
      ips: ['0.0.0.0/0', '::/0'],
      network: 'any'
    },
    action: 'OUTBOUND',
    targetOutboundTag: 'outbound-de-frankfurt',
    destination: '0.0.0.0/0',
    destType: 'cidr',
    source: 'All Clients',
    protocol: 'Any',
    createdAt: '2026-08-01',
    matchCount: 894000
  }
];

export const ROUTING_PRESETS: RoutingPreset[] = [
  {
    id: 'preset-iran-direct',
    name: 'Iran Local Traffic Direct Bypass',
    nameFa: 'ظ‡ط¯ط§غŒطھ ظ…ط³طھظ‚غŒظ… طھط±ط§ظپغŒع© ط¯ط§ط®ظ„غŒ ط§غŒط±ط§ظ† (ط¨ط§ظ†ع©â€Œظ‡ط§ ظˆ ط¯ط§ظ…ظ†ظ‡â€Œظ‡ط§غŒ .ir)',
    description: 'Routes all Iranian IP ranges (geoip:ir) and national domains (geosite:ir) directly to save VPN traffic and bypass banking restrictions.',
    descriptionFa: 'طھط±ط§ظپغŒع© ع©ظ„غŒظ‡ ط¨ط§ظ†ع©â€Œظ‡ط§طŒ ط³ط§غŒطھâ€Œظ‡ط§غŒ ط¯ظˆظ„طھغŒ ظˆ ط¯ط§ظ…ظ†ظ‡â€Œظ‡ط§غŒ ظ…ط­ظ„غŒ ط¨ظ‡ طµظˆط±طھ ظ…ط³طھظ‚غŒظ… ظˆ ط¨ط¯ظˆظ† ط§ظپطھ ط³ط±ط¹طھ ط±ط¯ ظˆ ط¨ط¯ظ„ ظ…غŒâ€Œط´ظˆط¯.',
    category: 'direct',
    rules: [
      {
        name: 'Iran Domestic GeoIP & GeoSite Direct',
        description: 'Bypasses domestic Iranian banking and gov systems.',
        enabled: true,
        conditions: {
          ips: ['geoip:ir', 'geoip:private'],
          domains: ['geosite:ir', 'suffix:.ir'],
          network: 'any'
        },
        action: 'DIRECT',
        targetOutboundTag: 'direct'
      }
    ]
  },
  {
    id: 'preset-private-direct',
    name: 'Private LAN & RFC1918 Direct',
    nameFa: 'ظ‡ط¯ط§غŒطھ ظ…ط³طھظ‚غŒظ… ط´ط¨ع©ظ‡â€Œظ‡ط§غŒ ظ…ط­ظ„غŒ (LAN / RFC1918)',
    description: 'Bypasses internal LAN, loopback, and private IPv4/IPv6 networks.',
    descriptionFa: 'ط¢ط¯ط±ط³â€Œظ‡ط§غŒ ط´ط¨ع©ظ‡ ظ…ط­ظ„غŒ (ظ…ط§ظ†ظ†ط¯ 192.168.x.x ظˆ 10.x.x.x) ظ…ط³طھظ‚غŒظ…ط§ظ‹ ط¨ط¯ظˆظ† ط§ط±ط³ط§ظ„ ط¨ظ‡ طھط§ظ†ظ„ ظ„ظˆط¯ ظ…غŒâ€Œط´ظˆظ†ط¯.',
    category: 'direct',
    rules: [
      {
        name: 'Private Networks Direct',
        description: 'Bypasses 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, and 127.0.0.1.',
        enabled: true,
        conditions: {
          ips: ['geoip:private', '127.0.0.1/32', '192.168.0.0/16', '10.0.0.0/8'],
          network: 'any'
        },
        action: 'DIRECT',
        targetOutboundTag: 'direct'
      }
    ]
  },
  {
    id: 'preset-adblock',
    name: 'AdGuard & Telemetry DNS Blackhole',
    nameFa: 'ظپغŒظ„طھط± ظˆ ظ…ط³ط¯ظˆط¯ط³ط§ط²غŒ طھط¨ظ„غŒط؛ط§طھ ظˆ ط±ط¯غŒط§ط¨â€Œظ‡ط§ (Ad-Block)',
    description: 'Silently drops known marketing trackers, popup ad networks, and spyware telemetry.',
    descriptionFa: 'ط¯ط§ظ…ظ†ظ‡â€Œظ‡ط§غŒ طھط¨ظ„غŒط؛ط§طھغŒ ظˆ ط³غŒط³طھظ…â€Œظ‡ط§غŒ ط±ط¯غŒط§ط¨غŒ ط±ط§ ط¨ط¯ظˆظ† ط§طھظ„ط§ظپ طھط±ط§ظپغŒع© ط¯ط± ظ‡ط³طھظ‡ Xray ظ…ط³ط¯ظˆط¯ ظ…غŒâ€Œع©ظ†ط¯.',
    category: 'security',
    rules: [
      {
        name: 'Block Ad & Telemetry Domains',
        description: 'Blackholes geosite:category-ads-all and analytics trackers.',
        enabled: true,
        conditions: {
          domains: ['geosite:category-ads-all', 'keyword:telemetry', 'keyword:doubleclick', 'domain:adservice.google.com'],
          network: 'any'
        },
        action: 'BLOCK',
        targetOutboundTag: 'block'
      }
    ]
  },
  {
    id: 'preset-streaming-us',
    name: 'US Streaming Geolocation Routing',
    nameFa: 'ظ‡ط¯ط§غŒطھ طھط±ط§ظپغŒع© ط§ط³طھط±غŒظ…غŒظ†ع¯ ط¨ظ‡ ط³ط±ظˆط± ط¢ظ…ط±غŒع©ط§ (Netflix/Disney)',
    description: 'Routes Netflix, Disney+, Spotify, HBO Max, and Hulu through the US residential exit.',
    descriptionFa: 'ظ¾ظ„طھظپط±ظ…â€Œظ‡ط§غŒ ط§ط³طھط±غŒظ… ظˆ ظˆغŒط¯غŒظˆغŒغŒ ط±ط§ ط¨ط±ط§غŒ ط¯ط±غŒط§ظپطھ ع©غŒظپغŒطھ ط¨ط§ظ„ط§ ظˆ ظ…ط­طھظˆط§غŒ ط¢ظ…ط±غŒع©ط§ ط¨ظ‡ ط³ط±ظˆط± ط§غŒط§ظ„ط§طھ ظ…طھط­ط¯ظ‡ ظ‡ط¯ط§غŒطھ ظ…غŒâ€Œع©ظ†ط¯.',
    category: 'streaming',
    rules: [
      {
        name: 'US Media & Streaming Outbound',
        description: 'Routes geosite:netflix,spotify,disney to US Exit.',
        enabled: true,
        conditions: {
          domains: ['geosite:netflix', 'geosite:spotify', 'geosite:disney', 'domain:hulu.com', 'domain:hbomax.com'],
          network: 'tcp,udp'
        },
        action: 'EXIT SERVER',
        targetServerId: 'srv-us-02',
        targetOutboundTag: 'outbound-us-virginia'
      }
    ]
  },
  {
    id: 'preset-full-tunnel',
    name: 'Full Reverse Relay Tunnel (Anti-Filter)',
    nameFa: 'ظ‡ط¯ط§غŒطھ طھظ…ط§ظ… طھط±ط§ظپغŒع© ط§ط² طھط§ظ†ظ„ ظ…ط¹ع©ظˆط³ (ط¶ط¯ ظپغŒظ„طھط±غŒظ†ع¯)',
    description: 'Directs all non-domestic egress through the encrypted duplex reverse relay tunnel.',
    descriptionFa: 'طھظ…ط§ظ…غŒ طھط±ط§ظپغŒع© ع©ط§ط±ط¨ط±ط§ظ† ط±ط§ ط§ط² ط·ط±غŒظ‚ طھط§ظ†ظ„ ط¯ظˆط·ط±ظپظ‡ ط±ظ„ظ‡ ط¹ط¨ظˆط± ط¯ط§ط¯ظ‡ طھط§ ظپغŒظ„طھط±غŒظ†ع¯ ط³ط®طھâ€Œع¯غŒط±ط§ظ†ظ‡ ط¯ظˆط± ط²ط¯ظ‡ ط´ظˆط¯.',
    category: 'tunnel',
    rules: [
      {
        name: 'All Traffic via Relay Tunnel',
        description: 'Routes 0.0.0.0/0 to encrypted reverse tunnel.',
        enabled: true,
        conditions: {
          ips: ['0.0.0.0/0'],
          network: 'any'
        },
        action: 'TUNNEL',
        targetTunnelId: 'tun-01',
        targetOutboundTag: 'outbound-relay-tunnel'
      }
    ]
  }
];

// ---------------------------------------------------------------------------
// SERVICE CLASS
// ---------------------------------------------------------------------------

class RoutingService {
  private activeRules: RoutingRule[] = [];
  private draftRules: RoutingRule[] = [];
  private outbounds: OutboundDefinition[] = [];
  private balancers: BalancerDefinition[] = [];
  private activeOutputs: string | null = null;
  private installedOutbounds: OutboundDefinition[] = [];
  private installedBalancers: BalancerDefinition[] = [];
  private lastPolicyAppliedAt: string = new Date().toISOString();

  constructor() {
    this.loadState();
    this.captureOutputs();
  }

  private loadState() {
    if(liveServerDetected() || typeof localStorage === 'undefined') return;
    try {
      const activeRaw = localStorage.getItem(STORAGE_KEY_ACTIVE_RULES);
      if (activeRaw) {
        this.activeRules = JSON.parse(activeRaw);
      } else {
        this.activeRules = [...INITIAL_STRUCTURED_RULES];
        localStorage.setItem(STORAGE_KEY_ACTIVE_RULES, JSON.stringify(this.activeRules));
      }

      const draftRaw = localStorage.getItem(STORAGE_KEY_DRAFT_RULES);
      if (draftRaw) {
        this.draftRules = JSON.parse(draftRaw);
      } else {
        this.draftRules = JSON.parse(JSON.stringify(this.activeRules));
      }

      const outRaw = localStorage.getItem(STORAGE_KEY_OUTBOUNDS);
      if (outRaw) {
        this.outbounds = JSON.parse(outRaw);
      } else {
        this.outbounds = [...INITIAL_OUTBOUNDS];
        localStorage.setItem(STORAGE_KEY_OUTBOUNDS, JSON.stringify(this.outbounds));
      }

      const balRaw = localStorage.getItem(STORAGE_KEY_BALANCERS);
      if (balRaw) {
        this.balancers = JSON.parse(balRaw);
      } else {
        this.balancers = [...INITIAL_BALANCERS];
        localStorage.setItem(STORAGE_KEY_BALANCERS, JSON.stringify(this.balancers));
      }

      this.updateOutboundUsageCounts();
    } catch (e) {
      console.warn('Error loading routing state, using initial seeds:', e);
      this.activeRules = [...INITIAL_STRUCTURED_RULES];
      this.draftRules = JSON.parse(JSON.stringify(this.activeRules));
      this.outbounds = [...INITIAL_OUTBOUNDS];
      this.balancers = [...INITIAL_BALANCERS];
    }
  }

  private saveDraftState() {
    if(liveServerDetected()){this.updateOutboundUsageCounts();return;}
    localStorage.setItem(STORAGE_KEY_DRAFT_RULES, JSON.stringify(this.draftRules));
    this.updateOutboundUsageCounts();
  }

  private saveActiveState() {
    if(liveServerDetected())return;
    localStorage.setItem(STORAGE_KEY_ACTIVE_RULES, JSON.stringify(this.activeRules));
    this.lastPolicyAppliedAt = new Date().toISOString();
    this.updateOutboundUsageCounts();
  }

  private saveOutboundsState() {
    if(liveServerDetected())return;
    localStorage.setItem(STORAGE_KEY_OUTBOUNDS, JSON.stringify(this.outbounds));
  }

  private saveBalancersState() {
    if(liveServerDetected())return;
    localStorage.setItem(STORAGE_KEY_BALANCERS, JSON.stringify(this.balancers));
  }

  private updateOutboundUsageCounts() {
    const counts: Record<string, number> = {};
    for (const r of this.draftRules) {
      if (!r.enabled) continue;
      if (r.targetOutboundTag) {
        counts[r.targetOutboundTag] = (counts[r.targetOutboundTag] || 0) + 1;
      }
      if (r.action === 'DIRECT') {
        counts['direct'] = (counts['direct'] || 0) + 1;
      }
      if (r.action === 'BLOCK') {
        counts['block'] = (counts['block'] || 0) + 1;
      }
    }
    this.outbounds = this.outbounds.map(o => ({
      ...o,
      usedByRulesCount: counts[o.tag] || 0
    }));

    // Balancers
    const balCounts: Record<string, number> = {};
    for (const r of this.draftRules) {
      if (r.enabled && r.action === 'BALANCER' && r.targetBalancerTag) {
        balCounts[r.targetBalancerTag] = (balCounts[r.targetBalancerTag] || 0) + 1;
      }
    }
    this.balancers = this.balancers.map(b => ({
      ...b,
      usedByRulesCount: balCounts[b.tag] || 0
    }));
  }

  // -------------------------------------------------------------------------
  // RULES CRUD & REORDERING
  // -------------------------------------------------------------------------

  public getRules(): RoutingRule[] {
    return [...this.draftRules].sort((a, b) => a.priority - b.priority);
  }

  public getActiveRules(): RoutingRule[] {
    return [...this.activeRules].sort((a, b) => a.priority - b.priority);
  }
  public async refreshInstalled():Promise<void> {
    if(!await isLiveServer())return;
    this.activeRules=[];this.draftRules=[];this.outbounds=[];this.balancers=[];
    const [rules,state]=await Promise.all([liveRpc<RoutingRule[]>('getRoutes'),liveRpc<{outbounds:any[];outboundDefinitions?:OutboundDefinition[];balancers:any[];balancerDefinitions?:BalancerDefinition[]}>('getRoutingState')]);
    if(!state || Array.isArray(state))return;
    this.activeRules=rules;this.draftRules=structuredClone(rules);
    this.outbounds=state.outbounds.map(o=>({id:o.tag,tag:o.tag,name:o.tag,type:o.protocol==='freedom'?'direct':o.protocol==='blackhole'?'block':'xray-outbound',protocol:o.protocol,enabled:true,health:'static',usedByRulesCount:0,settings:o.settings,streamSettings:o.streamSettings}));
    if(state.outboundDefinitions)this.outbounds=structuredClone(state.outboundDefinitions);
    this.balancers=state.balancerDefinitions ? structuredClone(state.balancerDefinitions) : state.balancers.map(b=>({id:b.tag,tag:b.tag,name:b.tag,strategy:b.strategy?.type || 'random',selector:b.selector,members:[],fallbackTag:b.fallbackTag,usedByRulesCount:0,enabled:true}));
    this.updateOutboundUsageCounts();
    this.captureOutputs();
  }

  public getLastPolicyAppliedAt(): string {
    return this.lastPolicyAppliedAt;
  }

  public addRule(ruleData: Omit<RoutingRule, 'id' | 'status'>): RoutingRule {
    const id = `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    
    // Normalize priority if not explicit
    let priority = ruleData.priority;
    if (!priority || priority <= 0) {
      const maxPriority = this.draftRules.reduce((max, r) => Math.max(max, r.priority), 0);
      priority = maxPriority + 10;
    }

    const newRule: RoutingRule = {
      ...ruleData,
      id,
      priority,
      status: 'pending',
      createdAt: new Date().toISOString().split('T')[0]
    };

    this.draftRules.push(newRule);
    this.normalizePriorities();
    this.saveDraftState();
    return newRule;
  }

  public updateRule(id: string, updates: Partial<RoutingRule>): RoutingRule | null {
    const idx = this.draftRules.findIndex(r => r.id === id);
    if (idx === -1) return null;

    const existing = this.draftRules[idx];
    const updated: RoutingRule = {
      ...existing,
      ...updates,
      status: 'pending',
      updatedAt: new Date().toISOString().split('T')[0]
    };

    this.draftRules[idx] = updated;
    this.normalizePriorities();
    this.saveDraftState();
    return updated;
  }

  public deleteRule(id: string): boolean {
    const initialLen = this.draftRules.length;
    this.draftRules = this.draftRules.filter(r => r.id !== id);
    if (this.draftRules.length !== initialLen) {
      this.normalizePriorities();
      this.saveDraftState();
      return true;
    }
    return false;
  }

  public duplicateRule(id: string): RoutingRule | null {
    const target = this.draftRules.find(r => r.id === id);
    if (!target) return null;

    const copy: Omit<RoutingRule, 'id' | 'status'> = {
      ...JSON.parse(JSON.stringify(target)),
      name: `${target.name} (Copy)`,
      priority: target.priority + 5,
      enabled: false
    };

    return this.addRule(copy);
  }

  public toggleRule(id: string): RoutingRule | null {
    const target = this.draftRules.find(r => r.id === id);
    if (!target) return null;
    return this.updateRule(id, { enabled: !target.enabled });
  }

  public moveRule(id: string, direction: 'up' | 'down'): boolean {
    const sorted = [...this.draftRules].sort((a, b) => a.priority - b.priority);
    const index = sorted.findIndex(r => r.id === id);
    if (index === -1) return false;

    if (direction === 'up' && index > 0) {
      const temp = sorted[index].priority;
      sorted[index].priority = sorted[index - 1].priority;
      sorted[index - 1].priority = temp;
    } else if (direction === 'down' && index < sorted.length - 1) {
      const temp = sorted[index].priority;
      sorted[index].priority = sorted[index + 1].priority;
      sorted[index + 1].priority = temp;
    } else {
      return false;
    }

    this.draftRules = sorted;
    this.normalizePriorities();
    this.saveDraftState();
    return true;
  }

  public reorderRules(orderedIds: string[]): void {
    const newRules: RoutingRule[] = [];
    orderedIds.forEach((id, index) => {
      const rule = this.draftRules.find(r => r.id === id);
      if (rule) {
        newRules.push({
          ...rule,
          priority: (index + 1) * 10,
          status: 'pending'
        });
      }
    });

    // Add any missing
    this.draftRules.forEach(r => {
      if (!orderedIds.includes(r.id)) {
        newRules.push({
          ...r,
          priority: (newRules.length + 1) * 10,
          status: 'pending'
        });
      }
    });

    this.draftRules = newRules;
    this.saveDraftState();
  }

  private normalizePriorities() {
    this.draftRules.sort((a, b) => a.priority - b.priority);
    this.draftRules.forEach((r, idx) => {
      r.priority = (idx + 1) * 10;
    });
  }

  // -------------------------------------------------------------------------
  // STAGING & DIFF PIPELINE
  // -------------------------------------------------------------------------

  private captureOutputs(): void {
    this.activeOutputs = this.outputSignature();
    this.installedOutbounds = structuredClone(this.outbounds);
    this.installedBalancers = structuredClone(this.balancers);
  }

  private outputSignature(): string {
    return JSON.stringify({outbounds:this.outbounds.map(({health,latencyMs,usedByRulesCount,...o})=>o),balancers:this.balancers.map(({usedByRulesCount,...b})=>b)});
  }

  public getDiff(): RoutingConfigDiff {
    const activeMap = new Map<string, RoutingRule>(this.activeRules.map(r => [r.id, r]));
    const draftMap = new Map<string, RoutingRule>(this.draftRules.map(r => [r.id, r]));

    const addedRules: RoutingRule[] = [];
    const modifiedRules: {
      ruleId: string;
      ruleName: string;
      changes: { field: string; oldVal: any; newVal: any }[];
    }[] = [];
    const removedRules: RoutingRule[] = [];

    // Check added & modified
    for (const draft of this.draftRules) {
      const active = activeMap.get(draft.id);
      if (!active) {
        addedRules.push(draft);
      } else {
        const changes: { field: string; oldVal: any; newVal: any }[] = [];
        if (active.name !== draft.name) changes.push({ field: 'name', oldVal: active.name, newVal: draft.name });
        if (active.enabled !== draft.enabled) changes.push({ field: 'enabled', oldVal: active.enabled, newVal: draft.enabled });
        if (active.priority !== draft.priority) changes.push({ field: 'priority', oldVal: active.priority, newVal: draft.priority });
        if (active.action !== draft.action) changes.push({ field: 'action', oldVal: active.action, newVal: draft.action });
        if (active.targetOutboundTag !== draft.targetOutboundTag) changes.push({ field: 'targetOutbound', oldVal: active.targetOutboundTag, newVal: draft.targetOutboundTag });
        if (active.targetTunnelId !== draft.targetTunnelId) changes.push({ field: 'targetTunnel', oldVal: active.targetTunnelId, newVal: draft.targetTunnelId });
        if (active.targetServerId !== draft.targetServerId) changes.push({ field: 'targetServer', oldVal: active.targetServerId, newVal: draft.targetServerId });
        if (active.targetBalancerTag !== draft.targetBalancerTag) changes.push({ field: 'targetBalancer', oldVal: active.targetBalancerTag, newVal: draft.targetBalancerTag });
        
        // Deep conditions check
        if (JSON.stringify(active.conditions) !== JSON.stringify(draft.conditions)) {
          changes.push({ field: 'conditions', oldVal: active.conditions, newVal: draft.conditions });
        }

        if (changes.length > 0) {
          modifiedRules.push({
            ruleId: draft.id,
            ruleName: draft.name,
            changes
          });
        }
      }
    }

    // Check removed
    for (const active of this.activeRules) {
      if (!draftMap.has(active.id)) {
        removedRules.push(active);
      }
    }

    const reordered = addedRules.length === 0 && removedRules.length === 0 && modifiedRules.some(m => m.changes.some(c => c.field === 'priority'));
    const hasPendingChanges = addedRules.length > 0 || modifiedRules.length > 0 || removedRules.length > 0 || this.activeOutputs !== this.outputSignature();

    return {
      hasPendingChanges,
      addedRules,
      modifiedRules,
      removedRules,
      reordered,
      oldRuleCount: this.activeRules.length,
      newRuleCount: this.draftRules.length
    };
  }

  public async applyChanges(): Promise<{ success: boolean; appliedCount: number; message: string }> {
    if(await isLiveServer()) {
      try {
        const definitions=this.outbounds.map(({latencyMs,...outbound})=>({...outbound,health:'static',usedByRulesCount:0}));
        const result=await liveRpc<{success:boolean;appliedCount:number;message:string}>('applyRoutingRules',[this.getRules(),definitions,this.balancers]);
        if(result.success)await this.refreshInstalled();
        return result;
      }catch(error){return {success:false,appliedCount:0,message:String(error)};}
    }
    const validation = this.validateRules();
    if (!validation.isValid) {
      return {
        success: false,
        appliedCount: 0,
        message: `Cannot apply routing rules: ${validation.errorsCount} critical validation errors detected.`
      };
    }

    // Mark all as active
    this.draftRules = this.draftRules.map(r => ({ ...r, status: r.enabled ? 'active' : 'disabled' }));
    this.activeRules = JSON.parse(JSON.stringify(this.draftRules));
    this.saveActiveState();
    this.saveDraftState();
    this.captureOutputs();

    return {
      success: true,
      appliedCount: this.activeRules.length,
      message: `Successfully compiled and applied ${this.activeRules.length} routing rules to Xray core.`
    };
  }

  public discardChanges(): void {
    this.outbounds = structuredClone(this.installedOutbounds);
    this.balancers = structuredClone(this.installedBalancers);
    this.draftRules = JSON.parse(JSON.stringify(this.activeRules));
    this.saveDraftState();
  }

  // -------------------------------------------------------------------------
  // VALIDATION ENGINE
  // -------------------------------------------------------------------------

  public validateRules(): RoutingValidationResult {
    const issues: RoutingValidationIssue[] = [];
    const validOutboundTags = new Set(this.outbounds.filter(o => o.enabled).map(o => o.tag));
    const validBalancerTags = new Set(this.balancers.filter(b => b.enabled).map(b => b.tag));
    const seenPriorities = new Map<number, string>();
    const seenNames = new Map<string, string>();

    for (const rule of this.draftRules) {
      // 1. Priority collision
      if (seenPriorities.has(rule.priority)) {
        issues.push({
          type: 'error',
          ruleId: rule.id,
          ruleName: rule.name,
          field: 'priority',
          message: `Duplicate priority ${rule.priority} with rule "${seenPriorities.get(rule.priority)}".`,
          suggestion: 'Ensure every rule has a unique evaluation priority sequence.'
        });
      } else {
        seenPriorities.set(rule.priority, rule.name);
      }

      // 2. Name check
      if (!rule.name || !rule.name.trim()) {
        issues.push({
          type: 'error',
          ruleId: rule.id,
          field: 'name',
          message: 'Rule name cannot be empty.'
        });
      }

      // 3. Match conditions check
      const cond = rule.conditions || {};
      const hasDomains = cond.domains && cond.domains.length > 0;
      const hasIps = cond.ips && cond.ips.length > 0;
      const hasPort = Boolean(cond.port && cond.port.trim());
      const hasInbounds = cond.inboundTags && cond.inboundTags.length > 0;
      const hasClients = cond.clientIds && cond.clientIds.length > 0;
      const hasProtocols = cond.protocols && cond.protocols.length > 0;
      const hasSourceIps = cond.sourceIps && cond.sourceIps.length > 0;

      if (!hasDomains && !hasIps && !hasPort && !hasInbounds && !hasClients && !hasProtocols && !hasSourceIps) {
        issues.push({
          type: 'warning',
          ruleId: rule.id,
          ruleName: rule.name,
          message: 'Rule has no specific match conditions and will match ALL traffic.',
          suggestion: 'Add a Domain, IP, Client, or Port filter to prevent premature matching.'
        });
      }

      // 4. Target validation
      if (rule.action === 'OUTBOUND') {
        if (!rule.targetOutboundTag) {
          issues.push({
            type: 'error',
            ruleId: rule.id,
            ruleName: rule.name,
            field: 'targetOutboundTag',
            message: 'Action is OUTBOUND but no target Outbound is selected.',
            suggestion: 'Select an available Xray outbound.'
          });
        } else if (!validOutboundTags.has(rule.targetOutboundTag)) {
          issues.push({
            type: 'error',
            ruleId: rule.id,
            ruleName: rule.name,
            field: 'targetOutboundTag',
            message: `Referenced outbound tag "${rule.targetOutboundTag}" does not exist in the Outbounds catalog.`,
            suggestion: 'Re-assign to a valid outbound tag.'
          });
        }
      }

      if (rule.action === 'BALANCER') {
        if (!rule.targetBalancerTag) {
          issues.push({
            type: 'error',
            ruleId: rule.id,
            ruleName: rule.name,
            field: 'targetBalancerTag',
            message: 'Action is BALANCER but no Balancer Pool is selected.',
            suggestion: 'Select an available balancer pool.'
          });
        } else if (!validBalancerTags.has(rule.targetBalancerTag)) {
          issues.push({
            type: 'error',
            ruleId: rule.id,
            ruleName: rule.name,
            field: 'targetBalancerTag',
            message: `Referenced balancer pool "${rule.targetBalancerTag}" does not exist in Balancers catalog.`,
            suggestion: 'Re-assign to a valid balancer pool.'
          });
        }
      }

      if (rule.action === 'TUNNEL' && !rule.targetTunnelId) {
        issues.push({
          type: 'error',
          ruleId: rule.id,
          ruleName: rule.name,
          field: 'targetTunnelId',
          message: 'Action is TUNNEL but no Relay Tunnel destination is selected.'
        });
      }

      if (rule.action === 'EXIT SERVER' && !rule.targetServerId) {
        issues.push({
          type: 'error',
          ruleId: rule.id,
          ruleName: rule.name,
          field: 'targetServerId',
          message: 'Action is EXIT SERVER but no Exit Node is selected.'
        });
      }
    }

    const errorsCount = issues.filter(i => i.type === 'error').length;
    const warningsCount = issues.filter(i => i.type === 'warning').length;

    return {
      isValid: errorsCount === 0,
      errorsCount,
      warningsCount,
      issues
    };
  }

  // -------------------------------------------------------------------------
  // ROUTE SIMULATOR
  // -------------------------------------------------------------------------

  public async simulateRoute(req: RouteSimulationRequest): Promise<RouteSimulationResult> {
    if(await isLiveServer()){
      try {
        const liveRes = await liveRpc<RouteSimulationResult>('simulateInstalledRoute',[req]);
        return {
          ...liveRes,
          isLiveServerDecision: true
        };
      } catch (error: any) {
        const local = this.predictRouteLocal(req);
        return {
          ...local,
          isLiveServerDecision: false,
          reason: `Local rule engine prediction (Live server Xray query unavailable: ${error?.message || error})`
        };
      }
    }
    const local = this.predictRouteLocal(req);
    return {
      ...local,
      isLiveServerDecision: false
    };
  }

  public predictRouteLocal(req: RouteSimulationRequest): RouteSimulationResult {
    const reqDomain = (req.domain || '').toLowerCase().trim();
    const reqIp = (req.ip || '').trim();
    if (!reqDomain && !reqIp) {
      throw new Error('A destination domain or IP is required for route simulation');
    }
    if (typeof req.port === 'number' && (req.port < 1 || req.port > 65535)) {
      throw new Error('Port must be between 1 and 65535');
    }

    const sortedRules = [...this.draftRules].sort((a, b) => a.priority - b.priority);
    const evaluationSteps: RuleEvaluationStep[] = [];
    let matchedRule: RoutingRule | null = null;
    let matchReason = 'Default Fallback';

    const reqPort = req.port;
    const reqNetwork = req.network;
    const reqProtocol = (req.protocol || '').toLowerCase().trim();
    const reqClientId = req.clientId;
    const reqSourceIp = req.sourceIp;
    const reqInbound = req.inboundTag;

    for (const rule of sortedRules) {
      if (!rule.enabled) {
        evaluationSteps.push({
          ruleId: rule.id,
          ruleName: rule.name,
          priority: rule.priority,
          matched: false,
          matchDetails: 'Rule is disabled (Inactive)',
          skippedReason: 'Disabled'
        });
        continue;
      }

      const cond = rule.conditions || {};
      const matches: string[] = [];
      let doesMatch = true;

      // Check Domain match
      if (cond.domains && cond.domains.length > 0) {
        if (!reqDomain) {
          doesMatch = false;
        } else {
          const domainHit = cond.domains.some(pattern => {
            const p = pattern.toLowerCase().trim();
            if (p.startsWith('geosite:')) {
              const cat = p.replace('geosite:', '');
              if (cat === 'ir' && (reqDomain.endsWith('.ir') || reqDomain.includes('shaparak') || reqDomain.includes('divar') || reqDomain.includes('snapp') || reqDomain.includes('digikala'))) return true;
              if (cat === 'category-ads-all' && (reqDomain.includes('doubleclick') || reqDomain.includes('adservice') || reqDomain.includes('telemetry') || reqDomain.includes('analytics'))) return true;
              if (cat === 'netflix' && reqDomain.includes('netflix')) return true;
              if (cat === 'spotify' && reqDomain.includes('spotify')) return true;
              if (cat === 'disney' && reqDomain.includes('disney')) return true;
              return reqDomain.includes(cat);
            }
            if (p.startsWith('full:')) {
              const exact = p.replace('full:', '');
              return reqDomain === exact;
            }
            if (p.startsWith('suffix:') || p.startsWith('domain:')) {
              const clean = p.split(':')[1];
              return reqDomain === clean || reqDomain.endsWith('.' + clean);
            }
            if (p.startsWith('keyword:')) {
              const kw = p.split(':')[1];
              return reqDomain.includes(kw);
            }
            if (p.startsWith('.')) {
              return reqDomain.endsWith(p);
            }
            return reqDomain === p || reqDomain.endsWith('.' + p);
          });

          if (domainHit) {
            matches.push(`Domain matched patterns (${cond.domains.join(', ')})`);
          } else {
            doesMatch = false;
          }
        }
      }

      // Check IP match
      if (doesMatch && cond.ips && cond.ips.length > 0) {
        if (!reqIp) {
          if (!cond.domains || cond.domains.length === 0) doesMatch = false;
        } else {
          const ipHit = cond.ips.some(pattern => {
            if (pattern === 'geoip:ir' && (reqIp.startsWith('185.') || reqIp.startsWith('5.') || reqIp.startsWith('91.'))) return true;
            if (pattern === 'geoip:private' && (reqIp.startsWith('192.168.') || reqIp.startsWith('10.') || reqIp.startsWith('127.'))) return true;
            if (pattern === '0.0.0.0/0' || pattern === '::/0') return true;
            return reqIp === pattern || reqIp.startsWith(pattern.replace('/24', '').replace('/16', ''));
          });

          if (ipHit) {
            matches.push(`IP matched patterns (${cond.ips.join(', ')})`);
          } else if (!cond.domains || cond.domains.length === 0) {
            doesMatch = false;
          }
        }
      }

      // Check Network
      if (doesMatch && cond.network && cond.network !== 'any') {
        if (cond.network === 'tcp' && reqNetwork !== 'tcp') doesMatch = false;
        if (cond.network === 'udp' && reqNetwork !== 'udp') doesMatch = false;
        if (doesMatch) matches.push(`Network matches ${cond.network.toUpperCase()}`);
      }

      // Check Port
      const portSpec = cond.port || (Array.isArray((cond as any).portRanges) ? (cond as any).portRanges.join(',') : '');
      if (doesMatch && portSpec && portSpec.trim()) {
        const portStr = portSpec.trim();
        const portMatches = portStr.split(',').some(pPart => {
          if (pPart.includes('-')) {
            const [min, max] = pPart.split('-').map(Number);
            return reqPort >= min && reqPort <= max;
          }
          return Number(pPart.trim()) === reqPort;
        });
        if (portMatches) {
          matches.push(`Port ${reqPort} matches policy (${portSpec})`);
        } else {
          doesMatch = false;
        }
      }

      // Check Client / User ID
      if (doesMatch && cond.clientIds && cond.clientIds.length > 0) {
        if (cond.clientIds.includes('All Clients') || (reqClientId && cond.clientIds.includes(reqClientId))) {
          matches.push(`Client "${reqClientId || 'Any'}" matched`);
        } else {
          doesMatch = false;
        }
      }

      // Check Inbound Tag
      if (doesMatch && cond.inboundTags && cond.inboundTags.length > 0) {
        if (reqInbound && cond.inboundTags.includes(reqInbound)) {
          matches.push(`Inbound "${reqInbound}" matched`);
        } else {
          doesMatch = false;
        }
      }

      // Check Protocol
      if (doesMatch && cond.protocols && cond.protocols.length > 0) {
        if (reqProtocol && cond.protocols.map(p => p.toLowerCase()).includes(reqProtocol)) {
          matches.push(`Sniffed protocol "${reqProtocol}" matched`);
        } else {
          doesMatch = false;
        }
      }

      if (doesMatch && matches.length > 0) {
        matchedRule = rule;
        matchReason = matches.join(' • ');
        evaluationSteps.push({
          ruleId: rule.id,
          ruleName: rule.name,
          priority: rule.priority,
          matched: true,
          matchDetails: `MATCHED: ${matchReason}`
        });
        break; // First match wins
      } else {
        evaluationSteps.push({
          ruleId: rule.id,
          ruleName: rule.name,
          priority: rule.priority,
          matched: false,
          matchDetails: 'Criteria did not match destination or source parameters'
        });
      }
    }

    if (!matchedRule) {
      return {
        isLiveServerDecision: false,
        matchedRuleId: null,
        matchedRuleName: 'Default System Direct Egress',
        priority: 9999,
        action: 'DIRECT',
        target: 'direct',
        reason: 'No configured rules matched. Fallback to direct connection.',
        evaluatedRules: evaluationSteps,
        finalOutbound: 'direct',
        timestamp: new Date().toLocaleTimeString(),
        simulatedLatencyMs: 12,
        resolvedServer: 'direct (Freedom)',
        dnsDecision: 'Local ISP DNS Resolver',
        explanation: 'Traffic did not match any custom rules; forwarded directly to default network egress.'
      };
    }

    let finalTarget = 'direct';
    let latency = 25;
    if (matchedRule.action === 'DIRECT') {
      finalTarget = 'direct (Freedom)';
      latency = 8;
    } else if (matchedRule.action === 'BLOCK') {
      finalTarget = 'block (Blackhole)';
      latency = 0;
    } else if (matchedRule.action === 'TUNNEL') {
      finalTarget = `Tunnel: ${matchedRule.targetTunnelId || 'IR-DE Relay'}`;
      latency = 44;
    } else if (matchedRule.action === 'EXIT SERVER') {
      finalTarget = `Exit Node: ${matchedRule.targetServerId || 'srv-us-02'}`;
      latency = 112;
    } else if (matchedRule.action === 'BALANCER') {
      finalTarget = `Balancer Pool: ${matchedRule.targetBalancerTag || 'eu-latency-pool'}`;
      latency = 36;
    } else {
      finalTarget = matchedRule.targetOutboundTag || 'outbound-de-frankfurt';
      latency = 38;
    }

    const dnsDecision = matchedRule.action === 'DIRECT' 
      ? 'Local ISP DNS Resolver' 
      : matchedRule.action === 'BLOCK' 
      ? 'NXDOMAIN returned by Sorna Smart DNS' 
      : 'Encrypted DNS via Exit Node';
    const explanation = `Destination matched rule #${matchedRule.priority} (${matchedRule.name}). Action: ${matchedRule.action}. Details: ${matchReason}`;

    return {
      isLiveServerDecision: false,
      matchedRuleId: matchedRule.id,
      matchedRuleName: matchedRule.name,
      priority: matchedRule.priority,
      action: matchedRule.action,
      target: finalTarget,
      reason: matchReason,
      evaluatedRules: evaluationSteps,
      finalOutbound: finalTarget,
      timestamp: new Date().toLocaleTimeString(),
      simulatedLatencyMs: latency,
      resolvedServer: finalTarget,
      dnsDecision,
      explanation
    };
  }

  // -------------------------------------------------------------------------
  // OUTBOUNDS & BALANCERS CRUD
  // -------------------------------------------------------------------------

  public getOutbounds(): OutboundDefinition[] {
    if(liveServerDetected())return this.outbounds.map(({latencyMs,...outbound})=>({...outbound,health:'static'}));
    return this.outbounds;
  }

  public saveOutbound(outboundData: Partial<OutboundDefinition>): OutboundDefinition {
    if (outboundData.id) {
      const idx = this.outbounds.findIndex(o => o.id === outboundData.id);
      if (idx !== -1) {
        this.outbounds[idx] = { ...this.outbounds[idx], ...outboundData } as OutboundDefinition;
        this.saveOutboundsState();
        return this.outbounds[idx];
      }
    }

    const id = `out-${Date.now().toString(36)}`;
    const newOutbound: OutboundDefinition = {
      id,
      tag: outboundData.tag || `outbound-${Date.now().toString(36).slice(-4)}`,
      name: outboundData.name || 'Custom Outbound',
      type: outboundData.type || 'xray-outbound',
      protocol: outboundData.protocol || 'freedom',
      serverAddress: outboundData.serverAddress,
      serverPort: outboundData.serverPort,
      targetServerId: outboundData.targetServerId,
      targetTunnelId: outboundData.targetTunnelId,
      enabled: outboundData.enabled ?? true,
      health: 'healthy',
      latencyMs: outboundData.latencyMs || 40,
      usedByRulesCount: 0,
      description: outboundData.description
    };

    this.outbounds.push(newOutbound);
    this.saveOutboundsState();
    return newOutbound;
  }

  public deleteOutbound(id: string): { success: boolean; error?: string } {
    const target = this.outbounds.find(o => o.id === id);
    if (!target) return { success: false, error: 'Outbound not found' };

    if (target.type === 'direct' || target.type === 'block') {
      return { success: false, error: 'Cannot delete built-in system outbounds (direct/block).' };
    }

    // Check if used by any active or draft rule
    const isUsed = this.draftRules.some(r => r.targetOutboundTag === target.tag && r.enabled);
    if (isUsed) {
      return {
        success: false,
        error: `Outbound "${target.name}" (${target.tag}) is currently referenced by active routing rules. Reassign or delete those rules first.`
      };
    }

    this.outbounds = this.outbounds.filter(o => o.id !== id);
    this.saveOutboundsState();
    return { success: true };
  }

  public getBalancers(): BalancerDefinition[] {
    return this.balancers;
  }

  public saveBalancer(balancerData: Partial<BalancerDefinition>): BalancerDefinition {
    if (balancerData.id) {
      const idx = this.balancers.findIndex(b => b.id === balancerData.id);
      if (idx !== -1) {
        this.balancers[idx] = { ...this.balancers[idx], ...balancerData } as BalancerDefinition;
        this.saveBalancersState();
        return this.balancers[idx];
      }
    }

    const id = `bal-${Date.now().toString(36)}`;
    const newBalancer: BalancerDefinition = {
      id,
      tag: balancerData.tag || `balancer-${Date.now().toString(36).slice(-4)}`,
      name: balancerData.name || 'Custom Balancer Pool',
      strategy: balancerData.strategy || 'leastPing',
      selector: balancerData.selector || ['*'],
      members: balancerData.members || [],
      enabled: balancerData.enabled ?? true,
      usedByRulesCount: 0,
      fallbackTag: balancerData.fallbackTag || 'direct',
      description: balancerData.description
    };

    this.balancers.push(newBalancer);
    this.saveBalancersState();
    return newBalancer;
  }

  public deleteBalancer(id: string): { success: boolean; error?: string } {
    const target = this.balancers.find(b => b.id === id);
    if (!target) return { success: false, error: 'Balancer pool not found' };

    const isUsed = this.draftRules.some(r => r.targetBalancerTag === target.tag && r.enabled);
    if (isUsed) {
      return {
        success: false,
        error: `Balancer pool "${target.name}" (${target.tag}) is referenced by active routing rules. Reassign those rules first.`
      };
    }

    this.balancers = this.balancers.filter(b => b.id !== id);
    this.saveBalancersState();
    return { success: true };
  }

  // -------------------------------------------------------------------------
  // IMPORT & EXPORT
  // -------------------------------------------------------------------------

  public exportRules(ruleIds?: string[]): string {
    const rulesToExport = ruleIds && ruleIds.length > 0
      ? this.draftRules.filter(r => ruleIds.includes(r.id))
      : this.draftRules;

    const exportBundle = {
      version: '2.0.0',
      exportedAt: new Date().toISOString(),
      generator: 'Sorna VPN Routing Engine / Xray v5 Compatible',
      rulesCount: rulesToExport.length,
      rules: rulesToExport,
      outbounds: this.outbounds.filter(o => o.type !== 'direct' && o.type !== 'block'),
      balancers: this.balancers
    };

    return JSON.stringify(exportBundle, null, 2);
  }

  public importRules(jsonString: string, mode: 'merge' | 'replace'): { success: boolean; importedCount: number; message: string; issues?: string[] } {
    try {
      const parsed = JSON.parse(jsonString);
      const incomingRules: any[] = Array.isArray(parsed) ? parsed : (parsed.rules || []);
      
      if (!Array.isArray(incomingRules) || incomingRules.length === 0) {
        return { success: false, importedCount: 0, message: 'Invalid format: No valid routing rules found in the JSON payload.' };
      }

      const issues: string[] = [];
      const sanitizedRules: RoutingRule[] = [];

      for (let i = 0; i < incomingRules.length; i++) {
        const r = incomingRules[i];
        if (!r.name) {
          issues.push(`Rule at index ${i} missing required "name" property.`);
          continue;
        }

        const id = r.id || `imported-${Date.now().toString(36)}-${i}`;
        const sanitized: RoutingRule = {
          id,
          priority: r.priority || (i + 1) * 10,
          name: r.name,
          description: r.description || '',
          enabled: r.enabled ?? true,
          status: 'pending',
          conditions: r.conditions || {
            domains: r.destination && r.destType === 'domain' ? [r.destination] : [],
            ips: r.destination && (r.destType === 'cidr' || r.destType === 'ip') ? [r.destination] : [],
            network: r.protocol === 'UDP' ? 'udp' : r.protocol === 'TCP' ? 'tcp' : 'any'
          },
          action: r.action || 'DIRECT',
          targetOutboundTag: r.targetOutboundTag,
          targetTunnelId: r.targetTunnelId,
          targetServerId: r.targetServerId,
          targetBalancerTag: r.targetBalancerTag,
          createdAt: new Date().toISOString().split('T')[0]
        };

        sanitizedRules.push(sanitized);
      }

      if (mode === 'replace') {
        this.draftRules = sanitizedRules;
      } else {
        // Merge mode
        for (const sr of sanitizedRules) {
          const existingIdx = this.draftRules.findIndex(er => er.id === sr.id || er.name.toLowerCase() === sr.name.toLowerCase());
          if (existingIdx !== -1) {
            this.draftRules[existingIdx] = sr;
          } else {
            this.draftRules.push(sr);
          }
        }
      }

      this.normalizePriorities();
      this.saveDraftState();

      return {
        success: true,
        importedCount: sanitizedRules.length,
        message: `Successfully imported ${sanitizedRules.length} rules (${mode === 'replace' ? 'Replaced current catalog' : 'Merged with existing catalog'}). Review and apply pending changes.`,
        issues: issues.length > 0 ? issues : undefined
      };
    } catch (e: any) {
      return {
        success: false,
        importedCount: 0,
        message: `JSON parse error: ${e.message || 'Invalid JSON syntax'}`
      };
    }
  }

  public applyPreset(presetId: string): { success: boolean; addedCount: number; message: string } {
    const preset = ROUTING_PRESETS.find(p => p.id === presetId);
    if (!preset) return { success: false, addedCount: 0, message: 'Preset not found' };

    let count = 0;
    for (const r of preset.rules) {
      this.addRule({
        ...r,
        priority: (this.draftRules.length + 1) * 10
      });
      count++;
    }

    return {
      success: true,
      addedCount: count,
      message: `Applied preset "${preset.name}". Added ${count} rules to staged configuration.`
    };
  }
}

export const routingService = new RoutingService();
