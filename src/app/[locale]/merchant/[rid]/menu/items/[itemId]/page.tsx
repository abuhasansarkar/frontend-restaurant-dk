import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { ItemEditor } from '@/components/merchant/item-editor';
import { Permitted } from '@/components/merchant/permitted';

/** M08 — `/menu/items/new` creates, `/menu/items/<id>` edits. */
export default function MenuItemPage() {
  return (
    <AreaGate>
      <Permitted permission="menu.write">
        {/* Reads the item id from the URL. */}
        <Suspense>
          <ItemEditor />
        </Suspense>
      </Permitted>
    </AreaGate>
  );
}
