import { geoEquirectangular, geoPath, geoGraticule, GeoProjection } from 'd3-geo';
import * as topojson from 'topojson-client';
import countriesJson from 'world-atlas/countries-110m.json';

export interface GeoCoordinate {
  lat: number;
  lon: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
}

export interface CountryFeatureItem {
  id: string | number;
  name: string;
  d: string;
}

// Global ISO 3166-1 numeric code mapping to standard country name & code
export const ISO_NUMERIC_TO_COUNTRY: Record<string, { code: string; nameEn: string; nameFa: string }> = {
  '364': { code: 'IR', nameEn: 'Iran', nameFa: 'ایران' },
  '276': { code: 'DE', nameEn: 'Germany', nameFa: 'آلمان' },
  '840': { code: 'US', nameEn: 'United States', nameFa: 'ایالات متحده' },
  '792': { code: 'TR', nameEn: 'Turkey', nameFa: 'ترکیه' },
  '528': { code: 'NL', nameEn: 'Netherlands', nameFa: 'هلند' },
  '702': { code: 'SG', nameEn: 'Singapore', nameFa: 'سنگاپور' },
  '826': { code: 'GB', nameEn: 'United Kingdom', nameFa: 'بریتانیا' },
  '250': { code: 'FR', nameEn: 'France', nameFa: 'فرانسه' },
  '246': { code: 'FI', nameEn: 'Finland', nameFa: 'فنلاند' },
  '752': { code: 'SE', nameEn: 'Sweden', nameFa: 'سوئد' },
  '392': { code: 'JP', nameEn: 'Japan', nameFa: 'ژاپن' },
  '410': { code: 'KR', nameEn: 'South Korea', nameFa: 'کره جنوبی' },
  '156': { code: 'CN', nameEn: 'China', nameFa: 'چین' },
  '643': { code: 'RU', nameEn: 'Russia', nameFa: 'روسیه' },
  '356': { code: 'IN', nameEn: 'India', nameFa: 'هند' },
  '036': { code: 'AU', nameEn: 'Australia', nameFa: 'استرالیا' },
  '124': { code: 'CA', nameEn: 'Canada', nameFa: 'کانادا' },
  '076': { code: 'BR', nameEn: 'Brazil', nameFa: 'برزیل' },
  '784': { code: 'AE', nameEn: 'United Arab Emirates', nameFa: 'امارات متحده عربی' },
  '682': { code: 'SA', nameEn: 'Saudi Arabia', nameFa: 'عربستان سعودی' },
  '634': { code: 'QA', nameEn: 'Qatar', nameFa: 'قطر' },
  '031': { code: 'AZ', nameEn: 'Azerbaijan', nameFa: 'آذربایجان' },
  '051': { code: 'AM', nameEn: 'Armenia', nameFa: 'ارمنستان' },
  '380': { code: 'IT', nameEn: 'Italy', nameFa: 'ایتالیا' },
  '724': { code: 'ES', nameEn: 'Spain', nameFa: 'اسپانیا' },
  '756': { code: 'CH', nameEn: 'Switzerland', nameFa: 'سوئیس' },
  '040': { code: 'AT', nameEn: 'Austria', nameFa: 'اتریش' },
  '616': { code: 'PL', nameEn: 'Poland', nameFa: 'لهستان' },
  '710': { code: 'ZA', nameEn: 'South Africa', nameFa: 'آفریقای جنوبی' },
  '578': { code: 'NO', nameEn: 'Norway', nameFa: 'نروژ' },
  '208': { code: 'DK', nameEn: 'Denmark', nameFa: 'دانمارک' },
  '056': { code: 'BE', nameEn: 'Belgium', nameFa: 'بلژیک' },
  '372': { code: 'IE', nameEn: 'Ireland', nameFa: 'ایرلند' },
  '300': { code: 'GR', nameEn: 'Greece', nameFa: 'یونان' },
  '642': { code: 'RO', nameEn: 'Romania', nameFa: 'رومانی' },
  '804': { code: 'UA', nameEn: 'Ukraine', nameFa: 'اوکراین' },
  '368': { code: 'IQ', nameEn: 'Iraq', nameFa: 'عراق' },
  '586': { code: 'PK', nameEn: 'Pakistan', nameFa: 'پاکستان' },
  '004': { code: 'AF', nameEn: 'Afghanistan', nameFa: 'افغانستان' },
  '398': { code: 'KZ', nameEn: 'Kazakhstan', nameFa: 'قزاقستان' },
  '860': { code: 'UZ', nameEn: 'Uzbekistan', nameFa: 'ازبکستان' },
  '795': { code: 'TM', nameEn: 'Turkmenistan', nameFa: 'ترکمنستان' },
  '554': { code: 'NZ', nameEn: 'New Zealand', nameFa: 'نیوزیلند' },
  '484': { code: 'MX', nameEn: 'Mexico', nameFa: 'مکزیک' },
  '032': { code: 'AR', nameEn: 'Argentina', nameFa: 'آرژانتین' },
  '152': { code: 'CL', nameEn: 'Chile', nameFa: 'شیلی' },
  '170': { code: 'CO', nameEn: 'Colombia', nameFa: 'کلمبیا' },
  '818': { code: 'EG', nameEn: 'Egypt', nameFa: 'مصر' },
  '504': { code: 'MA', nameEn: 'Morocco', nameFa: 'مراکش' },
  '566': { code: 'NG', nameEn: 'Nigeria', nameFa: 'نیجریه' },
  '404': { code: 'KE', nameEn: 'Kenya', nameFa: 'کنیا' },
  '764': { code: 'TH', nameEn: 'Thailand', nameFa: 'تایلند' },
  '704': { code: 'VN', nameEn: 'Vietnam', nameFa: 'ویتنام' },
  '360': { code: 'ID', nameEn: 'Indonesia', nameFa: 'اندونزی' },
  '458': { code: 'MY', nameEn: 'Malaysia', nameFa: 'مالزی' },
  '608': { code: 'PH', nameEn: 'Philippines', nameFa: 'فیلیپین' }
};

// Setup high-precision standard world cartographic projection
// Mapped to SVG coordinate space [0, 0, 1000, 500]
const rawTopology = countriesJson as any;
const geoLandFeature = topojson.feature(rawTopology, rawTopology.objects.land) as any;
const geoCountriesFeature = topojson.feature(rawTopology, rawTopology.objects.countries) as any;

export const defaultProjection: GeoProjection = geoEquirectangular()
  .scale(159.155) // Standard 1000px width for 360 deg
  .center([0, 0])
  .translate([500, 250]);

const pathGenerator = geoPath().projection(defaultProjection);

// Pre-render the entire continuous landmass outline
export const WORLD_LAND_PATH = pathGenerator(geoLandFeature) || '';

// Pre-render individual high-precision country paths
export const WORLD_COUNTRY_PATHS: CountryFeatureItem[] = (geoCountriesFeature.features || []).map((feat: any, idx: number) => {
  const rawId = feat.id !== undefined && feat.id !== null ? String(feat.id) : `country-${idx}`;
  const idStr = rawId.padStart(3, '0');
  const info = ISO_NUMERIC_TO_COUNTRY[idStr] || ISO_NUMERIC_TO_COUNTRY[rawId] || { code: 'UNKNOWN', nameEn: `Country ${rawId}`, nameFa: `کشور ${rawId}` };
  const d = pathGenerator(feat) || '';
  return {
    id: `${rawId}-${idx}`,
    name: info.nameEn,
    d
  };
});

// Pre-render country borders mesh (interior boundaries)
const bordersMesh = topojson.mesh(rawTopology, rawTopology.objects.countries, (a: any, b: any) => a !== b);
export const WORLD_BORDERS_PATH = pathGenerator(bordersMesh) || '';

// Pre-render cartographic graticules (lat/lon grid lines)
const graticuleGenerator = geoGraticule().step([30, 30]);
export const GRATICULE_GRID_PATH = pathGenerator(graticuleGenerator()) || '';

// Pre-render Equator & Prime meridian
const equatorFeature = {
  type: 'LineString',
  coordinates: [[-180, 0], [180, 0]]
} as any;
export const EQUATOR_LINE_PATH = pathGenerator(equatorFeature) || '';

const primeMeridianFeature = {
  type: 'LineString',
  coordinates: [[0, -90], [0, 90]]
} as any;
export const PRIME_MERIDIAN_PATH = pathGenerator(primeMeridianFeature) || '';

// Accurate geographic projection from lat/lon to SVG [x, y]
export function projectGeoToSvg(
  lat: number,
  lon: number,
  _width = 1000,
  _height = 500
): ProjectedPoint {
  const result = defaultProjection([lon, lat]);
  if (!result) {
    return { x: 500, y: 250 };
  }
  return {
    x: Math.round(result[0] * 10) / 10,
    y: Math.round(result[1] * 10) / 10
  };
}

// Exact geographic coordinates of all major datacenters and nodes
export const CITY_COORDINATES: Record<string, GeoCoordinate> = {
  // Iranian nodes & provinces
  'tehran': { lat: 35.6892, lon: 51.3890 },
  'tabriz': { lat: 38.0800, lon: 46.2919 },
  'isfahan': { lat: 32.6546, lon: 51.6680 },
  'shiraz': { lat: 29.5918, lon: 52.5837 },
  'mashhad': { lat: 36.2605, lon: 59.6168 },
  'ahvaz': { lat: 31.3183, lon: 48.6706 },
  'karaj': { lat: 35.8400, lon: 50.9391 },
  'qom': { lat: 34.6401, lon: 50.8764 },
  'rasht': { lat: 37.2809, lon: 49.5924 },
  'kermanshah': { lat: 34.3277, lon: 47.0778 },
  'kish': { lat: 26.5578, lon: 53.9789 },
  
  // European nodes & datacenters
  'frankfurt': { lat: 50.1109, lon: 8.6821 },
  'amsterdam': { lat: 52.3676, lon: 4.9041 },
  'london': { lat: 51.5074, lon: -0.1278 },
  'paris': { lat: 48.8566, lon: 2.3522 },
  'helsinki': { lat: 60.1699, lon: 24.9384 },
  'stockholm': { lat: 59.3293, lon: 18.0686 },
  'warsaw': { lat: 52.2297, lon: 21.0122 },
  'zurich': { lat: 47.3769, lon: 8.5417 },
  'vienna': { lat: 48.2082, lon: 16.3738 },
  'milan': { lat: 45.4642, lon: 9.1900 },
  'madrid': { lat: 40.4168, lon: -3.7038 },
  'barcelona': { lat: 41.3879, lon: 2.1699 },
  'oslo': { lat: 59.9139, lon: 10.7522 },
  'copenhagen': { lat: 55.6761, lon: 12.5683 },
  'prague': { lat: 50.0755, lon: 14.4378 },
  'dublin': { lat: 53.3498, lon: -6.2603 },
  'brussels': { lat: 50.8503, lon: 4.3517 },

  // Middle East & Nearby hubs
  'istanbul': { lat: 41.0082, lon: 28.9784 },
  'ankara': { lat: 39.9334, lon: 32.8597 },
  'izmir': { lat: 38.4237, lon: 27.1428 },
  'dubai': { lat: 25.2048, lon: 55.2708 },
  'abu dhabi': { lat: 24.4539, lon: 54.3773 },
  'doha': { lat: 25.2854, lon: 51.5310 },
  'riyadh': { lat: 24.7136, lon: 46.6753 },
  'jeddah': { lat: 21.5433, lon: 39.1728 },
  'muscat': { lat: 23.5880, lon: 58.3829 },
  'kuwait': { lat: 29.3759, lon: 47.9774 },
  'manama': { lat: 26.2285, lon: 50.5860 },
  'baku': { lat: 40.4093, lon: 49.8671 },
  'yerevan': { lat: 40.1792, lon: 44.4991 },
  'tbilisi': { lat: 41.7151, lon: 44.8271 },
  'tashkent': { lat: 41.2995, lon: 69.2401 },
  'almaty': { lat: 43.2220, lon: 76.8512 },

  // North America
  'ashburn': { lat: 39.0438, lon: -77.4874 },
  'virginia': { lat: 37.4316, lon: -78.6569 },
  'new york': { lat: 40.7128, lon: -74.0060 },
  'chicago': { lat: 41.8781, lon: -87.6298 },
  'dallas': { lat: 32.7767, lon: -96.7970 },
  'los angeles': { lat: 34.0522, lon: -118.2437 },
  'silicon valley': { lat: 37.3861, lon: -122.0839 },
  'san francisco': { lat: 37.7749, lon: -122.4194 },
  'seattle': { lat: 47.6062, lon: -122.3321 },
  'miami': { lat: 25.7617, lon: -80.1918 },
  'atlanta': { lat: 33.7490, lon: -84.3880 },
  'toronto': { lat: 43.6532, lon: -79.3832 },
  'montreal': { lat: 45.5017, lon: -73.5673 },
  'vancouver': { lat: 49.2827, lon: -123.1207 },

  // Asia & Oceania
  'singapore': { lat: 1.3521, lon: 103.8198 },
  'jurong': { lat: 1.3329, lon: 103.7436 },
  'tokyo': { lat: 35.6762, lon: 139.6503 },
  'osaka': { lat: 34.6937, lon: 135.5023 },
  'seoul': { lat: 37.5665, lon: 126.9780 },
  'hong kong': { lat: 22.3193, lon: 114.1694 },
  'taipei': { lat: 25.0330, lon: 121.5654 },
  'mumbai': { lat: 19.0760, lon: 72.8777 },
  'delhi': { lat: 28.6139, lon: 77.2090 },
  'bangalore': { lat: 12.9716, lon: 77.5946 },
  'chennai': { lat: 13.0827, lon: 80.2707 },
  'sydney': { lat: -33.8688, lon: 151.2093 },
  'melbourne': { lat: -37.8136, lon: 144.9631 },
  'auckland': { lat: -36.8485, lon: 174.7633 },
  'bangkok': { lat: 13.7563, lon: 100.5018 },
  'jakarta': { lat: -6.2088, lon: 106.8456 },
  'kuala lumpur': { lat: 3.1390, lon: 101.6869 },

  // South America & Africa
  'sao paulo': { lat: -23.5505, lon: -46.6333 },
  'rio de janeiro': { lat: -22.9068, lon: -43.1729 },
  'buenos aires': { lat: -34.6037, lon: -58.3816 },
  'santiago': { lat: -33.4489, lon: -70.6693 },
  'bogota': { lat: 4.7110, lon: -74.0721 },
  'johannesburg': { lat: -26.2041, lon: 28.0473 },
  'cape town': { lat: -33.9249, lon: 18.4241 },
  'cairo': { lat: 30.0444, lon: 31.2357 },
  'nairobi': { lat: -1.2921, lon: 36.8219 },
  'lagos': { lat: 6.5244, lon: 3.3792 }
};

export const COUNTRY_CODE_COORDINATES: Record<string, GeoCoordinate> = {
  'IR': { lat: 35.6892, lon: 51.3890 },
  'DE': { lat: 50.1109, lon: 8.6821 },
  'US': { lat: 39.0438, lon: -77.4874 },
  'SG': { lat: 1.3521, lon: 103.8198 },
  'NL': { lat: 52.3676, lon: 4.9041 },
  'GB': { lat: 51.5074, lon: -0.1278 },
  'FR': { lat: 48.8566, lon: 2.3522 },
  'FI': { lat: 60.1699, lon: 24.9384 },
  'SE': { lat: 59.3293, lon: 18.0686 },
  'TR': { lat: 41.0082, lon: 28.9784 },
  'AE': { lat: 25.2048, lon: 55.2708 },
  'JP': { lat: 35.6762, lon: 139.6503 },
  'KR': { lat: 37.5665, lon: 126.9780 },
  'HK': { lat: 22.3193, lon: 114.1694 },
  'AU': { lat: -33.8688, lon: 151.2093 },
  'CA': { lat: 43.6532, lon: -79.3832 },
  'BR': { lat: -23.5505, lon: -46.6333 },
  'ZA': { lat: -26.2041, lon: 28.0473 },
  'IN': { lat: 19.0760, lon: 72.8777 },
  'PL': { lat: 52.2297, lon: 21.0122 },
  'IT': { lat: 45.4642, lon: 9.1900 },
  'ES': { lat: 40.4168, lon: -3.7038 },
  'CH': { lat: 47.3769, lon: 8.5417 },
  'AT': { lat: 48.2082, lon: 16.3738 },
  'NO': { lat: 59.9139, lon: 10.7522 },
  'DK': { lat: 55.6761, lon: 12.5683 },
  'BE': { lat: 50.8503, lon: 4.3517 },
  'IE': { lat: 53.3498, lon: -6.2603 },
  'RU': { lat: 55.7558, lon: 37.6173 },
  'CN': { lat: 39.9042, lon: 116.4074 },
  'AZ': { lat: 40.4093, lon: 49.8671 },
  'AM': { lat: 40.1792, lon: 44.4991 },
  'GE': { lat: 41.7151, lon: 44.8271 },
  'QA': { lat: 25.2854, lon: 51.5310 },
  'SA': { lat: 24.7136, lon: 46.6753 }
};

// Resolve server node to exact lat/lon
export function resolveServerCoordinate(server: {
  id?: string;
  name?: string;
  country?: string;
  countryCode?: string;
  city?: string;
  location?: string;
}): GeoCoordinate {
  const city = (server.city || server.location || '').toLowerCase();
  const name = (server.name || '').toLowerCase();
  const country = (server.country || '').toLowerCase();
  const code = (server.countryCode || '').toUpperCase();

  // 1. Direct city lookup
  for (const [key, coord] of Object.entries(CITY_COORDINATES)) {
    if (city.includes(key) || name.includes(key)) {
      return coord;
    }
  }

  // 2. Country code lookup
  if (code && COUNTRY_CODE_COORDINATES[code]) {
    return COUNTRY_CODE_COORDINATES[code];
  }

  // 3. Country name keywords
  if (country.includes('iran') || name.includes('ir-') || name.includes('tehran') || name.includes('iran')) return CITY_COORDINATES['tehran'];
  if (country.includes('germany') || name.includes('de-') || name.includes('frankfurt')) return CITY_COORDINATES['frankfurt'];
  if (country.includes('united states') || country.includes('usa') || name.includes('us-') || name.includes('virginia')) return CITY_COORDINATES['ashburn'];
  if (country.includes('singapore') || name.includes('sg-')) return CITY_COORDINATES['singapore'];
  if (country.includes('netherland') || country.includes('holland') || name.includes('nl-') || name.includes('amsterdam')) return CITY_COORDINATES['amsterdam'];
  if (country.includes('turkey') || country.includes('turkiye') || name.includes('tr-') || name.includes('istanbul')) return CITY_COORDINATES['istanbul'];
  if (country.includes('emirates') || country.includes('uae') || name.includes('dubai')) return CITY_COORDINATES['dubai'];
  if (country.includes('united kingdom') || country.includes('uk') || country.includes('britain') || name.includes('gb-') || name.includes('london')) return CITY_COORDINATES['london'];
  if (country.includes('france') || name.includes('fr-') || name.includes('paris')) return CITY_COORDINATES['paris'];
  if (country.includes('finland') || name.includes('fi-') || name.includes('helsinki')) return CITY_COORDINATES['helsinki'];
  if (country.includes('sweden') || name.includes('se-') || name.includes('stockholm')) return CITY_COORDINATES['stockholm'];
  if (country.includes('japan') || name.includes('jp-') || name.includes('tokyo')) return CITY_COORDINATES['tokyo'];
  if (country.includes('korea') || name.includes('kr-') || name.includes('seoul')) return CITY_COORDINATES['seoul'];
  if (country.includes('australia') || name.includes('au-') || name.includes('sydney')) return CITY_COORDINATES['sydney'];
  if (country.includes('canada') || name.includes('ca-') || name.includes('toronto')) return CITY_COORDINATES['toronto'];
  if (country.includes('poland') || name.includes('pl-') || name.includes('warsaw')) return CITY_COORDINATES['warsaw'];
  if (country.includes('switzerland') || name.includes('ch-') || name.includes('zurich')) return CITY_COORDINATES['zurich'];

  // Default coordinate (Frankfurt Germany Datacenter Hub)
  return { lat: 50.1109, lon: 8.6821 };
}
