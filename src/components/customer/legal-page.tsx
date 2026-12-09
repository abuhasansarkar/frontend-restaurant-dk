import Link from 'next/link';
import type { ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { LEGAL_UPDATED, type LegalDoc } from '@/content/legal';
import { localizePath } from '@/i18n/config';
import { getLocale, getT } from '@/i18n/server';
import { BRAND_NAME } from '@/i18n/translate';
import { formatDate } from '@/lib/format';

export const brandify = (text: string) => text.replaceAll('{brand}', BRAND_NAME);
const APPROVED = process.env.NEXT_PUBLIC_LEGAL_APPROVED === 'true';

/** C18 — help and legal pages: breadcrumb, title, "last updated", sticky contents, prose. */
export async function LegalPage({ doc, children }: { doc: LegalDoc; children?: ReactNode }) {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  return (
    <article className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-caption text-ink-600">
        <Link href={localizePath(locale, '/')} className="hover:underline">
          {t('customer.city.home')}
        </Link>{' '}
        / <span aria-current="page">{doc.title}</span>
      </nav>
      <header className="flex flex-col gap-2">
        <h1 className="text-h1 font-bold text-ink-900">{doc.title}</h1>
        <p className="text-caption text-ink-600">{t('customer.legal.updated', { date: formatDate(`${LEGAL_UPDATED}T12:00:00Z`, locale) })}</p>
        <p className="max-w-[72ch] text-body-lg text-ink-800">{brandify(doc.intro)}</p>
      </header>
      {!APPROVED ? <Alert tone="warning">{t('customer.legal.draft')}</Alert> : null}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start">
        <nav aria-labelledby="toc-title" className="rounded-lg border border-border-subtle bg-surface p-4 lg:sticky lg:top-20">
          <p id="toc-title" className="mb-2 text-caption font-semibold tracking-wide text-ink-600 uppercase">
            {t('customer.legal.onThisPage')}
          </p>
          <ul className="flex flex-col gap-1 text-body">
            {doc.sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-brand-800 hover:underline">
                  {s.heading}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex max-w-[72ch] flex-col gap-8">
          {doc.sections.map((s) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-24">
              <h2 id={`${s.id}-h`} className="mb-2 text-h2 font-bold text-ink-900">
                {s.heading}
              </h2>
              {s.paragraphs.map((p, i) => (
                <p key={i} className="mb-3 text-body text-ink-800">
                  {brandify(p)}
                </p>
              ))}
              {s.table ? (
                <div className="overflow-x-auto rounded-md border border-border-subtle">
                  <table className="w-full text-left text-body">
                    <thead className="bg-surface-sunken">
                      <tr>
                        {s.table[0]!.map((h) => (
                          <th key={h} scope="col" className="px-3 py-2 font-semibold text-ink-900">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {s.table.slice(1).map((row) => (
                        <tr key={row[0]} className="border-t border-border-subtle">
                          {row.map((cell, i) =>
                            i === 0 ? (
                              <th key={i} scope="row" className="px-3 py-2 font-mono text-caption font-normal text-ink-900">
                                {cell}
                              </th>
                            ) : (
                              <td key={i} className="px-3 py-2 text-ink-800">
                                {cell}
                              </td>
                            ),
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ))}
          {children}
        </div>
      </div>
    </article>
  );
}
