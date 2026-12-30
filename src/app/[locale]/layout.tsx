import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import '../globals.css';
import { inter } from '../fonts';
import { Providers } from '@/components/providers';
import { LOCALES } from '@/i18n/config';
import { getLocale, getPublicMessages, getT } from '@/i18n/server';
import { HAS_ADDRESS_SCRIPT } from '@/lib/customer/location-key';
import { SITE_URL } from '@/lib/site';

export async function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const brand = t('brand.name');
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: brand, template: `%s · ${brand}` },
    description: t('footer.tagline'),
    icons: { apple: '/icons/apple-touch-icon.png' },
    appleWebApp: { capable: true, title: brand, statusBarStyle: 'default' },
    openGraph: {
      siteName: brand,
      locale: (await getLocale()) === 'en' ? 'en_GB' : 'da_DK',
      type: 'website',
      images: [{ url: '/icons/icon-512.png', width: 512, height: 512, alt: brand }],
    },
  };
}

export const viewport: Viewport = {
  themeColor: '#fbf6f1',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: LayoutProps<'/[locale]'>) {
  const locale = await getLocale();
  const messages = await getPublicMessages(locale);
  return (
    // The head script below may add `data-has-address` before React hydrates.
    <html lang={locale} className={inter.variable} suppressHydrationWarning>
      <body>
        <Providers locale={locale} messages={messages}>
          {children}
        </Providers>
        <Script id="rdk-has-address" strategy="beforeInteractive">
          {HAS_ADDRESS_SCRIPT}
        </Script>
      </body>
    </html>
  );
}
