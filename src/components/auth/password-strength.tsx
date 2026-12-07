'use client';

import { cn } from '@/lib/cn';
import { useT } from '@/i18n/client';

/** Advisory score 0–4. The server is the authority (length, common list, breach check). */
export function passwordScore(password: string): number {
  if (password.length < 10) return password.length === 0 ? 0 : 1;
  let score = 2;
  const classes = [/[a-zæøå]/, /[A-ZÆØÅ]/, /\d/, /[^A-Za-z0-9æøåÆØÅ]/].filter((r) => r.test(password)).length;
  if (password.length >= 14 || classes >= 3) score++;
  if (password.length >= 16 && classes >= 3) score++;
  return Math.min(score, 4);
}

const LEVELS = [
  { key: 'auth.strength.weak', bar: 'bg-danger' },
  { key: 'auth.strength.weak', bar: 'bg-danger' },
  { key: 'auth.strength.fair', bar: 'bg-warning' },
  { key: 'auth.strength.good', bar: 'bg-success' },
  { key: 'auth.strength.strong', bar: 'bg-success' },
] as const;

export function PasswordStrength({ password, id }: { password: string; id?: string }) {
  const t = useT();
  const score = passwordScore(password);
  const level = LEVELS[score]!;
  return (
    <div id={id} className="flex items-center gap-3" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn('h-1.5 flex-1 rounded-full', i <= score ? level.bar : 'bg-border-subtle')} />
        ))}
      </div>
      <span className="w-28 text-right text-caption text-ink-600">
        {password ? `${t('auth.strength.label')}: ${t(level.key)}` : ' '}
      </span>
    </div>
  );
}
