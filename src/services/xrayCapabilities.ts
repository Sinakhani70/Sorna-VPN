import { 
  XrayCapabilityProfile, 
  XrayProtocolType, 
  XrayTransportType, 
  XraySecurityType 
} from '../types/xray';

/**
 * Sorna VPN - Dynamic Xray Capability Profile
 * Default target profile: Xray-core v1.8.24+ / v24.x (Active Anti-Censorship Core)
 */
export const DEFAULT_XRAY_CAPABILITY_PROFILE: XrayCapabilityProfile = {
  version: '1.8.24',
  name: 'Xray-core Standard Enterprise & Stealth Profile',
  supportedProtocols: [
    'vless',
    'vmess',
    'trojan',
    'shadowsocks',
    'socks',
    'http',
    'dokodemo-door'
  ],
  supportedTransports: {
    vless: ['tcp', 'ws', 'grpc', 'httpupgrade', 'xhttp', 'mkcp'],
    vmess: ['tcp', 'ws', 'grpc', 'httpupgrade', 'mkcp'],
    trojan: ['tcp', 'ws', 'grpc', 'httpupgrade', 'xhttp'],
    shadowsocks: ['tcp', 'mkcp'],
    socks: ['tcp'],
    http: ['tcp'],
    'dokodemo-door': ['tcp']
  },
  supportedSecurity: {
    vless: ['reality', 'tls', 'none'],
    vmess: ['tls', 'none'],
    trojan: ['tls', 'reality', 'none'],
    shadowsocks: ['none'],
    socks: ['none'],
    http: ['tls', 'none'],
    'dokodemo-door': ['none']
  },
  supportedFlows: {
    // Flow is valid ONLY when transport is TCP and security is REALITY or TLS
    'vless+tcp+reality': ['xtls-rprx-vision'],
    'vless+tcp+tls': ['xtls-rprx-vision'],
    'default': []
  },
  ssCiphers: [
    '2022-blake3-aes-128-gcm',
    '2022-blake3-aes-256-gcm',
    '2022-blake3-chacha20-poly1305',
    'aes-128-gcm',
    'aes-256-gcm',
    'chacha20-ietf-poly1305'
  ],
  realityFingerprints: [
    'chrome',
    'firefox',
    'safari',
    'ios',
    'android',
    'edge',
    '360',
    'qq',
    'random',
    'randomized'
  ],
  supportsXhttp: true,
  supportsHttpUpgrade: true,
  supportsMultiModeGrpc: true,
  supportsFallbacks: (protocol: XrayProtocolType, transport: XrayTransportType, security: XraySecurityType) => {
    // Fallbacks in Xray require TCP/RAW transport with TLS or REALITY on VLESS or Trojan
    return (protocol === 'vless' || protocol === 'trojan') && 
      transport === 'tcp' && 
      (security === 'tls' || security === 'reality');
  }
};

/**
 * Checks if a combination of protocol, transport, and security is valid
 */
export function checkCombinationValidity(
  protocol: XrayProtocolType,
  transport: XrayTransportType,
  security: XraySecurityType,
  profile: XrayCapabilityProfile = DEFAULT_XRAY_CAPABILITY_PROFILE
): { valid: boolean; reason?: string } {
  // Protocol check
  if (!profile.supportedProtocols.includes(protocol)) {
    return { valid: false, reason: `Protocol ${protocol} is not supported by current core version (${profile.version}).` };
  }

  // Transport check
  const allowedTransports = profile.supportedTransports[protocol] || [];
  if (!allowedTransports.includes(transport)) {
    return { 
      valid: false, 
      reason: `Transport "${transport.toUpperCase()}" is incompatible with "${protocol.toUpperCase()}". Compatible transports: ${allowedTransports.map(t => t.toUpperCase()).join(', ')}.` 
    };
  }

  // Security check
  const allowedSecurity = profile.supportedSecurity[protocol] || [];
  if (!allowedSecurity.includes(security)) {
    return { 
      valid: false, 
      reason: `Security "${security.toUpperCase()}" is not supported by protocol "${protocol.toUpperCase()}". Allowed: ${allowedSecurity.map(s => s.toUpperCase()).join(', ')}.` 
    };
  }

  // REALITY compatibility checks:
  // REALITY requires TLS-like transports (TCP, gRPC, HTTPUpgrade, XHTTP) - not compatible with mKCP or WebSocket without special reverse-proxy
  if (security === 'reality') {
    if (transport === 'mkcp') {
      return { valid: false, reason: 'REALITY camouflage cannot operate over mKCP UDP transport.' };
    }
    if (transport === 'ws') {
      return { valid: false, reason: 'REALITY is not recommended over standard WebSocket in Xray; use TCP or gRPC for REALITY.' };
    }
    if (protocol !== 'vless' && protocol !== 'trojan') {
      return { valid: false, reason: 'REALITY is currently only supported with VLESS and Trojan protocols in Xray.' };
    }
  }

  // Shadowsocks only uses none for transport stream security
  if (protocol === 'shadowsocks' && security !== 'none') {
    return { valid: false, reason: 'Shadowsocks handles payload AEAD encryption natively; stream security must be "None".' };
  }

  // SOCKS only uses none for stream security
  if (protocol === 'socks' && security !== 'none') {
    return { valid: false, reason: 'SOCKS inbound listeners require stream security "None".' };
  }

  return { valid: true };
}

/**
 * Filter available transports for a given protocol
 */
export function getCompatibleTransports(
  protocol: XrayProtocolType,
  profile: XrayCapabilityProfile = DEFAULT_XRAY_CAPABILITY_PROFILE
): XrayTransportType[] {
  return profile.supportedTransports[protocol] || ['tcp'];
}

/**
 * Filter available security modes for a given protocol & transport
 */
export function getCompatibleSecurity(
  protocol: XrayProtocolType,
  transport: XrayTransportType,
  profile: XrayCapabilityProfile = DEFAULT_XRAY_CAPABILITY_PROFILE
): XraySecurityType[] {
  const allowed = profile.supportedSecurity[protocol] || ['none'];
  return allowed.filter(sec => checkCombinationValidity(protocol, transport, sec, profile).valid);
}

/**
 * Get valid flows for combination
 */
export function getCompatibleFlows(
  protocol: XrayProtocolType,
  transport: XrayTransportType,
  security: XraySecurityType,
  profile: XrayCapabilityProfile = DEFAULT_XRAY_CAPABILITY_PROFILE
): string[] {
  const key = `${protocol}+${transport}+${security}`;
  return profile.supportedFlows[key] || [];
}
