import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { ComboEditor } from '@/components/merchant/combos';
import { Permitted } from '@/components/merchant/permitted';

/** M10 — `/menu/combos/new` creates, `/menu/combos/<id>` edits. */
export default function ComboPage() {
  return (
    <AreaGate>
      <Permitted permission="menu.write">
        {/* Reads the combo id from the URL. */}
        <Suspense>
          <ComboEditor />
        </Suspense>
      </Permitted>
    </AreaGate>
  );
}
