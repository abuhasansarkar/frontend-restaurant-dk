import type da from './messages/da.json';

export type Messages = typeof da;

/** Dotted paths to every string in the dictionary, e.g. `common.save`. */
type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Leaves<Messages>;

export type Values = Record<string, string | number>;
export type Translate = (key: MessageKey, values?: Values) => string;

/** The platform name is not decided yet (D13); every wordmark reads it from here. */
export const BRAND_NAME = process.env.NEXT_PUBLIC_BRAND_NAME || 'Restaurant DK';

function lookup(messages: Messages, key: string): string | undefined {
  let node: unknown = messages;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

/**
 * `{count, plural, one {# vare} other {# varer}}`: Danish and English only pluralise on exactly 1,
 * so this one ICU form is enough. `#` is the value as passed (already number-formatted).
 */
const PLURAL = /\{(\w+), plural, one \{([^{}]*)\} other \{([^{}]*)\}\}/g;

export function paymentBrand(at = new Date()) {
  return at.getTime() >= Date.parse('2027-01-12T00:00:00+01:00') ? 'Vipps' : 'MobilePay';
}
export function createTranslator(messages: Messages): Translate {
  return (key, values) => {
    const template = lookup(messages, key);
    if (template === undefined) {
      if (process.env.NODE_ENV !== 'production') console.warn(`Missing message: ${key}`);
      return key;
    }
    const all: Values = { brand: BRAND_NAME, ...values };
    return (template.includes('MobilePay') ? template.replaceAll('MobilePay', paymentBrand()) : template)
      .replace(PLURAL, (match, name: string, one: string, other: string) =>
        name in all ? (Number(all[name]) === 1 ? one : other).replaceAll('#', String(all[name])) : match,
      )
      .replace(/\{(\w+)\}/g, (match, name: string) => (name in all ? String(all[name]) : match));
  };
}

/** Translate a key that is only known at runtime (e.g. a status from the API). */
export function translateDynamic(t: Translate, key: string, fallback: string): string {
  const result = t(key as MessageKey);
  return result === key ? fallback : result;
}
