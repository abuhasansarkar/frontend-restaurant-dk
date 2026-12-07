'use client';

import { useEffect, useRef } from 'react';
import { Alert } from '@/components/ui/alert';

/** Form-level error. Takes focus when it appears so screen-reader users hear it (AU01 §10). */
export function FormError({ message, className }: { message?: string | null; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) ref.current?.focus();
  }, [message]);
  if (!message) return null;
  return (
    <div ref={ref} tabIndex={-1} className={className}>
      <Alert tone="danger">{message}</Alert>
    </div>
  );
}
