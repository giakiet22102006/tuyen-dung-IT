export type VnRegionCode = 1 | 2 | 3 | 4;

export interface VnLocation {
  slug: string;
  name: string;
  shortName: string;
  region: VnRegionCode;
  addressLocality: string;
  addressRegion: string;
  addressCountry: "VN";
  isNationwide: boolean;
}

/**
 * Canonical Vietnamese IT job locations with Decree 293/2025/ND-CP wage regions
 * and Schema.org PostalAddress fields for Google Jobs JSON-LD.
 */
export const VN_LOCATIONS: readonly VnLocation[] = [
  {
    slug: "ho-chi-minh",
    name: "TP. Hồ Chí Minh",
    shortName: "TP.HCM",
    region: 1,
    addressLocality: "Thành phố Hồ Chí Minh",
    addressRegion: "Hồ Chí Minh",
    addressCountry: "VN",
    isNationwide: false,
  },
  {
    slug: "ha-noi",
    name: "Hà Nội",
    shortName: "Hà Nội",
    region: 1,
    addressLocality: "Hà Nội",
    addressRegion: "Hà Nội",
    addressCountry: "VN",
    isNationwide: false,
  },
  {
    slug: "da-nang",
    name: "Đà Nẵng",
    shortName: "Đà Nẵng",
    region: 2,
    addressLocality: "Đà Nẵng",
    addressRegion: "Đà Nẵng",
    addressCountry: "VN",
    isNationwide: false,
  },
  {
    slug: "can-tho",
    name: "Cần Thơ",
    shortName: "Cần Thơ",
    region: 2,
    addressLocality: "Cần Thơ",
    addressRegion: "Cần Thơ",
    addressCountry: "VN",
    isNationwide: false,
  },
  {
    slug: "hai-phong",
    name: "Hải Phòng",
    shortName: "Hải Phòng",
    region: 1,
    addressLocality: "Hải Phòng",
    addressRegion: "Hải Phòng",
    addressCountry: "VN",
    isNationwide: false,
  },
  {
    slug: "binh-duong",
    name: "Bình Dương",
    shortName: "Bình Dương",
    region: 1,
    addressLocality: "Thủ Dầu Một",
    addressRegion: "Bình Dương",
    addressCountry: "VN",
    isNationwide: false,
  },
  {
    slug: "hue",
    name: "Huế",
    shortName: "Huế",
    region: 2,
    addressLocality: "Huế",
    addressRegion: "Huế",
    addressCountry: "VN",
    isNationwide: false,
  },
  {
    slug: "nha-trang",
    name: "Nha Trang",
    shortName: "Nha Trang",
    region: 2,
    addressLocality: "Nha Trang",
    addressRegion: "Khánh Hòa",
    addressCountry: "VN",
    isNationwide: false,
  },
  {
    slug: "toan-quoc",
    name: "Toàn quốc",
    shortName: "Toàn quốc",
    region: 1,
    addressLocality: "Việt Nam",
    addressRegion: "Việt Nam",
    addressCountry: "VN",
    isNationwide: true,
  },
] as const;

const LOCATION_BY_SLUG: ReadonlyMap<string, VnLocation> = new Map(
  VN_LOCATIONS.map((location) => [location.slug, location])
);

export function getLocationBySlug(slug: string): VnLocation | undefined {
  return LOCATION_BY_SLUG.get(slug.trim().toLowerCase());
}

export function isValidCitySlug(slug: string): boolean {
  return LOCATION_BY_SLUG.has(slug.trim().toLowerCase());
}

export function formatCityLabel(slug: string): string {
  const normalized = slug.trim();
  if (!normalized) {
    return "Toàn quốc";
  }
  return getLocationBySlug(normalized)?.name ?? normalized;
}
