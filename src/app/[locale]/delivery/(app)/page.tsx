import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { TaskListPage } from '@/components/driver/tasks';

/** D03 — the driver's active tasks. */
export default function DriverTasksRoute() {
  return (
    <AreaGate>
      <Suspense>
        <TaskListPage />
      </Suspense>
    </AreaGate>
  );
}
