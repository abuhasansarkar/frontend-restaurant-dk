import type { MetadataRoute } from 'next';
import { BRAND_NAME } from '@/i18n/translate';

/**
 * Web app manifest. The main installer is the driver PWA (docs/frontend-ui-design/08 §1), so the
 * app is portrait-first; customers can install it too. Shortcuts jump straight into the staff apps.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND_NAME,
    short_name: BRAND_NAME,
    description: 'Bestil mad fra lokale restauranter. Levering eller afhentning, betal ved levering.',
    lang: 'da',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#fbf6f1',
    theme_color: '#fbf6f1',
    categories: ['food', 'shopping'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Udbringning', short_name: 'Udbringning', url: '/delivery', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Ordrer', short_name: 'Ordrer', url: '/merchant', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
