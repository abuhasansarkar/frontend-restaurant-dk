import { AreaGate } from '@/components/auth/area-gate';
import { ReviewModerationPage } from '@/components/admin/operations';

/** AD09 — review moderation. */
export default function ReviewmoderationRoute() {
  return (
    <AreaGate>
      <ReviewModerationPage />
    </AreaGate>
  );
}
