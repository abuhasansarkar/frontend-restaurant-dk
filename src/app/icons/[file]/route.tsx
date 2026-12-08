import { ImageResponse } from 'next/og';
import { BRAND_NAME } from '@/i18n/translate';

/** App icons for the web manifest and Apple touch icon: the brand initial on the primary orange (brand-700, AA with white). */
const ICONS: Record<string, { size: number; maskable: boolean }> = {
  'icon-192.png': { size: 192, maskable: false },
  'icon-512.png': { size: 512, maskable: false },
  'maskable-512.png': { size: 512, maskable: true },
  'apple-touch-icon.png': { size: 180, maskable: true },
};

export function generateStaticParams() {
  return Object.keys(ICONS).map((file) => ({ file }));
}

export async function GET(_req: Request, { params }: RouteContext<'/icons/[file]'>) {
  const icon = ICONS[(await params).file];
  if (!icon) return new Response('Not found', { status: 404 });
  const { size, maskable } = icon;
  const initial = (BRAND_NAME.trim()[0] ?? 'R').toUpperCase();
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#cc4a0b',
        color: '#ffffff',
        // Maskable icons fill the square (the OS crops); "any" icons get rounded corners.
        borderRadius: maskable ? 0 : size * 0.22,
        fontSize: size * (maskable ? 0.46 : 0.58),
        fontWeight: 700,
      }}
    >
      {initial}
    </div>,
    { width: size, height: size, headers: { 'Cache-Control': 'public, max-age=86400' } },
  );
}
