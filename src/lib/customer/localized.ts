import type { Locale } from '@/i18n/config';

/** Pick the English text when the UI is English and it exists; Danish is always present. */
export function localized(locale: Locale, da: string, en?: string | null): string {
  return locale === 'en' && en ? en : da;
}

/** `{ nameDa, nameEn }` → the name in the UI language. */
export function nameOf(locale: Locale, value: { nameDa?: string | null; nameEn?: string | null }): string {
  return localized(locale, value.nameDa ?? '', value.nameEn);
}

export function descriptionOf(
  locale: Locale,
  value: { descriptionDa?: string | null; descriptionEn?: string | null },
): string | null {
  const text = localized(locale, value.descriptionDa ?? '', value.descriptionEn);
  return text || null;
}
