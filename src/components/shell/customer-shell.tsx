import type { ReactNode } from 'react';
import { OfflineBanner } from '@/components/ui/states';
import { MaintenanceBanner } from '@/components/customer/maintenance-banner';
import { BottomTabBar } from './bottom-tab-bar';
import { CustomerFooter } from './customer-footer';
import { CustomerHeader } from './customer-header';

/** Customer shell: header, 1280 px content, footer; bottom tabs below md (03 §3.1). */
export function CustomerShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <CustomerHeader />
      <OfflineBanner />
      <MaintenanceBanner />
      {/* At least a screen tall, so the footer starts below the fold and content that loads in the browser
          does not push it around in view (CLS). */}
      <main id="main" tabIndex={-1} className="mx-auto min-h-dvh w-full max-w-7xl flex-1 px-4 py-6 pb-24 focus:outline-none md:px-6 md:pb-6">
        {children}
      </main>
      <CustomerFooter />
      <BottomTabBar set="customer" className="md:hidden" hideOn={['/checkout']} />
    </div>
  );
}
