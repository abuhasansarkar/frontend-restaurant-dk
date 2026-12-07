'use client';

import { useEffect } from 'react';
import { ErrorState } from '@/components/ui/states';

/** Error boundary for every page (C19). Shows the digest/request id as a reference. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="main" className="min-h-[60dvh] bg-canvas px-4">
      <ErrorState error={error} onRetry={retry} variant="page" />
    </main>
  );
}
