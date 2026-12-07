'use client';

import type { ReactNode } from 'react';
import { OfflineBanner } from '@/components/ui/states';
import { useT } from '@/i18n/client';
import { BottomTabBar } from './bottom-tab-bar';
import { LanguageSwitch } from './language-switch';
import { LogoutButton } from './logout-button';

/** Driver PWA shell: top bar + bottom tabs (Opgaver · Historik · Vagt), phone-first (08). */
export function DriverShell({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border-subtle bg-surface px-4">
        <span aria-hidden className="flex size-8 items-center justify-center rounded-lg bg-brand-500 text-body font-bold text-white">
          {t('brand.name').charAt(0)}
        </span>
        <p className="text-body-lg font-bold text-ink-900">{t('brand.driver')}</p>
        <div className="flex-1" />
        <LanguageSwitch />
        <LogoutButton loginPath="/delivery/login" />
      </header>
      <OfflineBanner />
      <main id="main" className="mx-auto w-full max-w-xl flex-1 px-4 pt-4 pb-24">
        {children}
      </main>
      <BottomTabBar set="driver" />
    </div>
  );
}
