import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { TerminalPage } from '@/components/merchant/terminal';

/** P06 — match card-terminal transactions to orders. */
export default function TerminalRoute() {
  return (
    <AreaGate>
      <Permitted permission="terminal.reconcile">
        <Suspense>
          <TerminalPage />
        </Suspense>
      </Permitted>
    </AreaGate>
  );
}
