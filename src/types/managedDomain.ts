/**
 * Sorna VPN - Managed Free Domain Types & Service Contracts
 * 
 * Defines domain models, state machine statuses, and API contracts
 * for the project-controlled Managed Free Hostname and ACME TLS infrastructure.
 */

export type ManagedDomainWorkflowState =
  | 'IDLE'
  | 'GENERATING_HOSTNAME'
  | 'CREATING_DNS'
  | 'WAITING_FOR_DNS'
  | 'DNS_VERIFIED'
  | 'REQUESTING_CERTIFICATE'
  | 'INSTALLING_CERTIFICATE'
  | 'VALIDATING_TLS'
  | 'ACTIVE'
  // Failure States
  | 'HOSTNAME_GENERATION_FAILED'
  | 'DNS_CREATE_FAILED'
  | 'DNS_PROPAGATION_TIMEOUT'
  | 'ACME_FAILED'
  | 'CERT_INSTALL_FAILED'
  | 'TLS_VALIDATION_FAILED';

export type DnsProviderType = 'cloudflare' | 'duckdns' | 'custom_api' | 'sslip' | 'nip' | 'open-domain' | 'unknown';
export type AcmeChallengeType = 'DNS-01' | 'HTTP-01';
export type DnsRecordType = 'A' | 'AAAA';

export interface ManagedDomainError {
  state: ManagedDomainWorkflowState;
  humanReason: string;
  humanReasonFa: string;
  technicalDetails: string;
  timestamp: string;
  suggestedAction?: 'retry' | 'regenerate' | 'check_ip' | 'contact_admin';
}

export interface DnsPropagationCheckResult {
  verified: boolean;
  hostname: string;
  expectedIp: string;
  resolvedIps: string[];
  resolverUsed: string;
  latencyMs: number;
  attemptsCount: number;
  lastCheckedAt: string;
  rawOutput?: string;
}

export interface ManagedDomain {
  tlsListenersActive?: boolean;
  id: string;
  serverId: string;
  serverName: string;
  hostname: string;
  publicIp: string;
  ipVersion: 'v4' | 'v6' | 'dual';
  baseDomain: string; // e.g. "sorna-tunnel.net"
  dnsProvider: DnsProviderType;
  dnsRecordId: string;
  dnsZone: string;
  dnsStatus: 'verified' | 'pending' | 'propagating' | 'failed';
  dnsTtl: number; // in seconds (e.g. 120 or 1 for auto)
  proxied: boolean; // false = DNS ONLY (Mandatory for arbitrary VPN protocols)
  certificateStatus: 'Healthy' | 'Issuing' | 'Expiring' | 'Renewal Failed' | 'Missing';
  autoRenew: boolean;
  acmeProvider: 'Let\'s Encrypt' | 'ZeroSSL';
  challengeType: AcmeChallengeType;
  keyType: 'ECC-P256' | 'RSA-2048' | 'ECC-P384';
  issuedAt: string;
  expiresAt: string;
  daysRemaining: number;
  lastRenewalAt?: string;
  nextRenewalAt?: string;
  lastCheckedAt: string;
  createdAt: string;
  usedByProtocols: string[];
  
  // Safe Migration & Regeneration Tracking
  isMigrating?: boolean;
  oldHostnamePendingCleanup?: string;
  migrationTargetHostname?: string;
  
  // State Machine Execution State
  currentState: ManagedDomainWorkflowState;
  lastError?: ManagedDomainError;
}

export interface CreateManagedDomainParams {
  serverId: string;
  publicIp?: string;
  locationCode?: string;
  serverSlug?: string;
  challengeType?: AcmeChallengeType;
  autoRenew?: boolean;
  keyType?: 'ECC-P256' | 'RSA-2048' | 'ECC-P384';
  acmeProvider?: 'Let\'s Encrypt' | 'ZeroSSL';
  domain?: string;
  hostname?: string;
}

export interface RegenerateHostnameParams {
  domainId: string;
  locationCode?: string;
}

export interface DeleteManagedDomainOptions {
  force?: boolean;
  unbindProtocols?: boolean;
}

export interface ManagedDomainStatusResponse {
  domain: ManagedDomain;
  propagation: DnsPropagationCheckResult;
  tlsValid: boolean;
  tlsIssuer?: string;
  tlsExpiryDays?: number;
}

export interface DnsResolverDiagnostic {
  name: string;
  address: string;
  status: 'resolved' | 'pending' | 'failed' | 'timeout';
  resolvedIp?: string;
  latencyMs: number;
}
