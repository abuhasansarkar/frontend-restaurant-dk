'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { localizePath, type Locale } from './config';
import { createTranslator, type Messages, type Translate } from './translate';

interface I18nContextValue {
  locale: Locale;
  t: Translate;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  locale,
  messages,
  children,
}: {
  locale: Locale;
  messages: Messages;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ locale, t: createTranslator(messages) }), [locale, messages]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useT/useLocale must be used inside <I18nProvider>');
  return ctx;
}

/** Client Component translator. */
export const useT = (): Translate => useI18n().t;
export const useLocale = (): Locale => useI18n().locale;

/** Localised href builder for links in Client Components. */
export function useHref(): (path: string) => string {
  const locale = useLocale();
  return (path) => localizePath(locale, path);
}
