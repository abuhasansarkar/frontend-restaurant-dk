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

/**
 * Namespaces only the staff areas use (merchant back office, admin, driver app, kitchen screen, design
 * system). They are three quarters of the dictionary, so public pages are sent the rest only, and each
 * staff area's layout adds these through `StaffMessages` (keeps the customer pages' HTML small).
 */
export const STAFF_NAMESPACES = ['merchant', 'admin', 'driver', 'kitchen', 'design'] as const;

function split(messages: Messages, staff: boolean): Messages {
  const names = new Set<string>(STAFF_NAMESPACES);
  return Object.fromEntries(Object.entries(messages).filter(([name]) => names.has(name) === staff)) as Messages;
}

/** What every page's client components get from the root layout. */
export async function getPublicMessages(locale?: Locale): Promise<Messages> {
  return split(await getMessages(locale), false);
}

/** The staff namespaces, added by the staff areas' layouts. */
export async function getStaffMessages(locale?: Locale): Promise<Messages> {
  return split(await getMessages(locale), true);
}

/** Server Component translator: `const t = await getT(); t('common.save')`. */
export async function getT(): Promise<Translate> {
  return createTranslator(await getMessages());
}
