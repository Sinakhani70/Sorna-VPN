import { CountryRoutingProfile } from '../types';

export const INITIAL_COUNTRY_PROFILES: CountryRoutingProfile[] = [
  {
    id: 'profile-ir',
    countryName: 'Iran Direct',
    countryCode: 'IR',
    mode: 'direct',
    cidrCount: 2841,
    domainCount: 14250,
    dnsMode: 'split',
    datasetSource: 'GeoLite2 + Sorna Curated IR List',
    datasetVersion: 'v2026.08.12',
    lastUpdated: '2026-09-12 04:15 UTC',
    health: 'healthy',
    customOverridesCount: 12
  },
  {
    id: 'profile-cn',
    countryName: 'China Direct',
    countryCode: 'CN',
    mode: 'direct',
    cidrCount: 8920,
    domainCount: 38400,
    dnsMode: 'split',
    datasetSource: 'Loyalsoldier GeoIP / GeoSite',
    datasetVersion: 'v2026.09.01',
    lastUpdated: '2026-09-10 18:30 UTC',
    health: 'healthy',
    customOverridesCount: 4
  },
  {
    id: 'profile-ru',
    countryName: 'Russia Direct',
    countryCode: 'RU',
    mode: 'direct',
    cidrCount: 4310,
    domainCount: 18900,
    dnsMode: 'split',
    datasetSource: 'Roskomnadzor & Community Bypass Lists',
    datasetVersion: 'v2026.08.28',
    lastUpdated: '2026-09-08 09:20 UTC',
    health: 'healthy',
    customOverridesCount: 0
  },
  {
    id: 'profile-full-vpn',
    countryName: 'Full VPN (All Routed)',
    countryCode: 'ALL',
    mode: 'vpn',
    cidrCount: 0,
    domainCount: 0,
    dnsMode: 'remote',
    datasetSource: 'Global Default Routing Table',
    datasetVersion: 'v1.0.0',
    lastUpdated: '2026-09-01 00:00 UTC',
    health: 'healthy',
    customOverridesCount: 0
  }
];
