import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { TaskDetailPage } from '@/components/driver/tasks';

/** D04 — one delivery and its next step. */
export default function TaskRoute() {
  return (
    <AreaGate>
      <Suspense>
        <TaskDetailPage />
      </Suspense>
    </AreaGate>
  );
}
