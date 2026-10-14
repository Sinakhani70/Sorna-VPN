// ============================================================================
// SORNA VPN — ROUTING & XRAY INBOUND/OUTBOUND ENGINE TYPES
// ============================================================================

export type RoutingAction = 
  | 'DIRECT' 
  | 'BLOCK' 
  | 'OUTBOUND' 
  | 'TUNNEL' 
  | 'EXIT SERVER' 
  | 'BALANCER' 
  | 'INHERIT'
  | 'VPN';

export type RoutingRuleStatus = 'active' | 'disabled' | 'pending' | 'invalid' | 'warning' | 'conflict';

export type NetworkType = 'tcp' | 'udp' | 'tcp,udp' | 'any';

export interface RoutingCondition {
  // Domain rules
  domains?: string[]; // exact, suffix:..., keyword:..., regexp:..., geosite:...
  // IP rules
  ips?: string[]; // IP, CIDR, geoip:...
  // Port rules
  port?: string; // e.g. "443", "80,443", "1000-2000"
  sourcePort?: string;
  // Network
  network?: NetworkType;
  // Inbound tags to match
  inboundTags?: string[];
  // Source IP/CIDR
  sourceIps?: string[];
  // Client/User matching (Sorna extension)
  clientIds?: string[];
  clientGroups?: string[];
  users?: string[];
  // Protocol sniffing (HTTP, TLS, BitTorrent, QUIC, DNS)
  protocols?: string[];
}

export interface RoutingRule {
  id: string;
  priority: number; // Evaluated from lowest number (highest priority) downwards
  name: string;
  description?: string;
  enabled: boolean;
  status?: RoutingRuleStatus;
  
  // Structured match conditions
  conditions?: RoutingCondition;
  
  // Action & Target
  action: RoutingAction;
  targetOutboundTag?: string; // If action == OUTBOUND
  targetTunnelId?: string;    // If action == TUNNEL
  targetServerId?: string;    // If action == EXIT SERVER
  targetBalancerTag?: string; // If action == BALANCER
  
  // Legacy / Flat compatibility fields
  source?: string;
  destination?: string;
  destType?: 'domain' | 'cidr' | 'ip' | 'country';
  protocol?: string;
  
  // Metadata
  createdAt?: string;
  updatedAt?: string;
  isPreset?: boolean;
  matchCount?: number;
}

export interface OutboundDefinition {
  id: string;
  tag: string;
  name: string;
  type: 'direct' | 'block' | 'xray-outbound' | 'tunnel' | 'exit-server' | 'proxy-chain';
  protocol: 'freedom' | 'blackhole' | 'vless' | 'vmess' | 'trojan' | 'shadowsocks' | 'wireguard' | 'ssh' | 'socks' | 'http';
  serverAddress?: string;
  serverPort?: number;
  targetServerId?: string;
  targetTunnelId?: string;
  enabled: boolean;
  health: 'healthy' | 'degraded' | 'unreachable' | 'static';
  latencyMs?: number;
  usedByRulesCount: number;
  settings?: Record<string, any>;
  streamSettings?: Record<string, any>;
  description?: string;
}

export type BalancerStrategy = 'random' | 'roundRobin' | 'leastPing' | 'leastLoad';

export interface BalancerMember {
  tag: string;
  name: string;
  type: 'outbound' | 'tunnel' | 'exit-server';
  health: 'healthy' | 'degraded' | 'down';
  latencyMs: number;
  loadPercent: number;
  weight: number;
}

export interface BalancerDefinition {
  id: string;
  tag: string;
  name: string;
  strategy: BalancerStrategy;
  selector: string[]; // Selects outbounds by tag/wildcard, e.g. ["outbound-de-*", "outbound-nl-*"]
  members: BalancerMember[];
  fallbackTag?: string;
  usedByRulesCount: number;
  description?: string;
  enabled: boolean;
}

export interface RouteSimulationRequest {
  domain: string;
  ip: string;
  port: number;
  network: 'tcp' | 'udp';
  protocol: string;
  clientId: string;
  sourceIp?: string;
  inboundTag?: string;
  serverId?: string;
}

export interface RuleEvaluationStep {
  ruleId: string;
  ruleName: string;
  priority: number;
  matched: boolean;
  matchDetails: string;
  skippedReason?: string;
}

export interface RouteSimulationResult {
  latencyAvailable?: boolean;
  traceAvailable?: boolean;
  isLiveServerDecision?: boolean;
  matchedRuleId: string | null;
  matchedRuleName: string;
  priority: number;
  action: RoutingAction;
  target: string;
  reason: string;
  evaluatedRules: RuleEvaluationStep[];
  finalOutbound: string;
  timestamp: string;
  simulatedLatencyMs: number;
  resolvedServer?: string;
  dnsDecision?: string;
  explanation?: string;
}

export interface RoutingValidationIssue {
  type: 'error' | 'warning' | 'conflict';
  ruleId?: string;
  ruleName?: string;
  field?: string;
  message: string;
  suggestion?: string;
}

export interface RoutingValidationResult {
  isValid: boolean;
  errorsCount: number;
  warningsCount: number;
  issues: RoutingValidationIssue[];
}

export interface RoutingConfigDiff {
  hasPendingChanges: boolean;
  addedRules: RoutingRule[];
  modifiedRules: {
    ruleId: string;
    ruleName: string;
    changes: { field: string; oldVal: any; newVal: any }[];
  }[];
  removedRules: RoutingRule[];
  reordered: boolean;
  oldRuleCount: number;
  newRuleCount: number;
}

export interface RoutingPreset {
  id: string;
  name: string;
  nameFa: string;
  description: string;
  descriptionFa: string;
  category: 'direct' | 'security' | 'streaming' | 'tunnel' | 'full';
  rules: Omit<RoutingRule, 'id' | 'priority' | 'status'>[];
}
