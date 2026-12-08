import type { Metadata } from 'next';
import Link from 'next/link';
import { Phone } from 'lucide-react';
import { FaqList } from '@/components/customer/faq-list';
import { FAQ } from '@/content/legal';
import { localizePath } from '@/i18n/config';
import { getLocale, getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.legal.help') };
}

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;

/** C18 — Help: FAQ and how to get in touch (the restaurant first for order questions). */
export default async function HelpPage() {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="flex flex-col gap-6">
        <h1 className="text-h1 font-bold text-ink-900">{t('customer.legal.help')}</h1>
        <FaqList groups={FAQ[locale]} />
      </div>
      <aside
        aria-labelledby="contact-title"
        className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1 lg:sticky lg:top-20"
      >
        <h2 id="contact-title" className="flex items-center gap-2 text-h3 font-bold text-ink-900">
          <Phone aria-hidden className="size-5 text-brand-700" />
          {t('customer.legal.contactTitle')}
        </h2>
        <p className="text-body text-ink-800">{t('customer.legal.contactBody')}</p>
        {SUPPORT_EMAIL ? (
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-brand-800 hover:underline">
            {SUPPORT_EMAIL}
          </a>
        ) : null}
        <ul className="mt-2 flex flex-col gap-1 border-t border-border-subtle pt-3 text-body">
          {(['privacy', 'terms', 'cookies', 'allergens'] as const).map((key) => (
            <li key={key}>
              <Link href={localizePath(locale, key === 'allergens' ? '/allergens-info' : `/${key}`)} className="text-brand-800 hover:underline">
                {t(`customer.legal.${key}`)}
              </Link>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
