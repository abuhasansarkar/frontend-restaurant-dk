import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { ReviewsPage } from '@/components/merchant/reviews';

/** M15 — reviews and public replies. */
export default function ReviewsRoute() {
  return (
    <AreaGate>
      <Permitted permission="review.read">
        <ReviewsPage />
      </Permitted>
    </AreaGate>
  );
}
