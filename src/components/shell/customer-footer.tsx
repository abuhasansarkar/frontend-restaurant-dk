import Link from 'next/link';
import { cacheLife } from 'next/cache';
import { localizePath } from '@/i18n/config';
import { getLocale, getT } from '@/i18n/server';
import type { MessageKey } from '@/i18n/translate';

/** The year is computed (fixes the stale "© 2025" in the reference) and cached for a day. */
async function currentYear(): Promise<number> {
  'use cache';
  cacheLife('days');
  return new Date().getFullYear();
}

const LINKS: Array<{ label: MessageKey; href: string }> = [
  { label: 'footer.about', href: '/help' },
  { label: 'footer.help', href: '/help' },
  { label: 'footer.becomePartner', href: '/merchant/apply' },
  { label: 'footer.privacy', href: '/privacy' },
  { label: 'footer.terms', href: '/terms' },
  { label: 'footer.cookies', href: '/cookies' },
  { label: 'footer.allergens', href: '/allergens-info' },
];

/** Who runs the site (Danish e-commerce act §7): name, CVR number, address and email, split by "|". */
const COMPANY = (process.env.NEXT_PUBLIC_COMPANY_INFO ?? '')
  .split('|')
  .map((part) => part.trim())
  .filter(Boolean)
  .join(' · ');

export async function CustomerFooter() {
  const [t, locale, year] = await Promise.all([getT(), getLocale(), currentYear()]);
  return (
    <footer className="mt-16 border-t border-border-subtle bg-surface pb-20 md:pb-0">
      <div className="mx-auto flex flex-col gap-6 px-4 py-10 md:px-6">
        <div>
          <p className="text-body-lg font-bold text-ink-900">{t('brand.name')}</p>
          <p className="mt-1 text-body text-ink-600">{t('footer.tagline')}</p>
        </div>
        <nav aria-label={t('footer.navigation')}>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {LINKS.map((link) => (
              <li key={link.label}>
                <Link href={localizePath(locale, link.href)} className="text-body text-ink-800 hover:text-brand-800 hover:underline">
                  {t(link.label)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="text-caption text-ink-500">
          {COMPANY ? <p>{COMPANY}</p> : null}
          <p>{t('footer.copyright', { year })}</p>
        </div>
      </div>
    </footer>
  );
}
