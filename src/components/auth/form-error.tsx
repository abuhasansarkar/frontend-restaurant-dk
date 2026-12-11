'use client';

import { useEffect, useRef } from 'react';
import { Alert } from '@/components/ui/alert';
import { cn } from '@/lib/cn';

/** Form-level error. Takes focus when it appears so screen-reader users hear it (AU01 §10). */
export function FormError({ message, className }: { message?: string | null; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) ref.current?.focus();
  }, [message]);
  if (!message) return null;
  return (
    // Focused by script for screen readers only: not interactive, so no focus ring.
    <div ref={ref} tabIndex={-1} className={cn('outline-none', className)}>
      <Alert tone="danger">{message}</Alert>
    </div>
  );
}
