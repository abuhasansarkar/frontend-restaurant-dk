import 'server-only';
import { notFound } from 'next/navigation';
import { locale as rootLocale } from 'next/root-params';
import { isLocale, type Locale } from './config';
import { createTranslator, type Messages, type Translate } from './translate';

const dictionaries: Record<Locale, () => Promise<Messages>> = {
  da: () => import('./messages/da.json').then((m) => m.default),
  en: () => import('./messages/en.json').then((m) => m.default as Messages),
};

/** The current locale from the `[locale]` root segment. Unknown values render the 404 page. */
export async function getLocale(): Promise<Locale> {
  const value = await rootLocale();
  if (!value || !isLocale(value)) notFound();
  return value;
}

export async function getMessages(locale?: Locale): Promise<Messages> {
  return dictionaries[locale ?? (await getLocale())]();
}

/** Server Component translator: `const t = await getT(); t('common.save')`. */
export async function getT(): Promise<Translate> {
  return createTranslator(await getMessages());
}
