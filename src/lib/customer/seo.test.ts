import { describe, expect, it } from 'vitest';
import { absoluteUrl, languageAlternates } from '@/lib/site';
import { jsonLdScript, restaurantJsonLd } from './seo';
import type { PublicRestaurant } from './menu';

const restaurant = {
  slug: 'demo-pizzeria',
  name: 'Demo Pizzeria',
  descriptionDa: 'Pizza på Vesterbro',
  descriptionEn: null,
  phone: '+4533123456',
  address: { street: 'Vesterbrogade 10', postcode: '1620', city: 'København V' },
  location: { lat: 55.67, lng: 12.56 },
  logo: { full: { webp: 'https://cdn/logo.webp' } },
  cover: null,
  cuisines: [{ code: 'pizza', nameDa: 'Pizza', nameEn: 'Pizza' }],
  rating: { average: 4.7, count: 15 },
  openingHours: [
    { weekday: 1, service: 'all', opensAt: '10:00', closesAt: '22:00' },
    { weekday: 7, service: 'pickup', opensAt: '12:00', closesAt: '20:00' },
    { weekday: 5, service: 'all', opensAt: '00:00', closesAt: '24:00' },
  ],
} as unknown as PublicRestaurant;

describe('site URLs', () => {
  it('builds absolute, localized URLs and hreflang alternates', () => {
    expect(absoluteUrl('da', '/r/x')).toBe('https://example.dk/r/x');
    expect(absoluteUrl('en', '/r/x')).toBe('https://example.dk/en/r/x');
    expect(languageAlternates('/r/x')).toEqual({ da: '/r/x', en: '/en/r/x', 'x-default': '/r/x' });
  });
});

describe('restaurant JSON-LD (C04)', () => {
  const ld = restaurantJsonLd(restaurant, 'en');

  it('describes the restaurant', () => {
    expect(ld).toMatchObject({
      '@type': 'Restaurant',
      '@id': 'https://example.dk/r/demo-pizzeria',
      url: 'https://example.dk/en/r/demo-pizzeria',
      description: 'Pizza på Vesterbro',
      image: 'https://cdn/logo.webp',
      servesCuisine: ['Pizza'],
      address: { postalCode: '1620', addressCountry: 'DK' },
      aggregateRating: { ratingValue: 4.7, reviewCount: 15 },
    });
  });

  it('lists delivery/all hours with ISO weekdays and no 24:00', () => {
    expect(ld.openingHoursSpecification).toEqual([
      expect.objectContaining({ dayOfWeek: 'https://schema.org/Monday', opens: '10:00', closes: '22:00' }),
      expect.objectContaining({ dayOfWeek: 'https://schema.org/Friday', opens: '00:00', closes: '23:59' }),
    ]);
  });

  it('omits the rating without reviews, and escapes markup', () => {
    expect(restaurantJsonLd({ ...restaurant, rating: { average: 0, count: 0 } } as PublicRestaurant, 'da').aggregateRating).toBeUndefined();
    expect(jsonLdScript({ name: '</script><b>' })).not.toContain('</script>');
  });
});
