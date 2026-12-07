/**
 * Cities with SEO landing pages (C03). The API lists restaurants around a point, so each city
 * has a centre; listings there show no fees or times until the visitor enters an address.
 */
export interface City {
  slug: string;
  nameDa: string;
  nameEn: string;
  lat: number;
  lng: number;
}

export const CITIES: City[] = [
  { slug: 'kobenhavn', nameDa: 'København', nameEn: 'Copenhagen', lat: 55.6761, lng: 12.5683 },
  { slug: 'aarhus', nameDa: 'Aarhus', nameEn: 'Aarhus', lat: 56.1572, lng: 10.2107 },
  { slug: 'odense', nameDa: 'Odense', nameEn: 'Odense', lat: 55.4038, lng: 10.4024 },
  { slug: 'aalborg', nameDa: 'Aalborg', nameEn: 'Aalborg', lat: 57.0488, lng: 9.9217 },
];

export const findCity = (slug: string) => CITIES.find((c) => c.slug === slug);
