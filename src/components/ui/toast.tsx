'use client';

import { create } from 'zustand';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n/client';

/**
 * Toasts (02 §2.6): bottom-right on desktop, bottom on mobile, 5 s, max 3 visible. They sit above the
 * bottom row, where sheets, save bars and the mobile tabs have their buttons, so they never cover those.
 * A bar that itself floats above the tabs is marked with `data-bottom-bar` and lifts them further.
 */

type ToastTone = 'success' | 'danger' | 'info';
interface ToastItem {
  id: number;
  tone: ToastTone;
  title: ReactNode;
  description?: ReactNode;
  action?: { label: string; onClick: () => void };
  duration: number;
}

interface ToastStore {
  toasts: ToastItem[];
  push: (toast: Omit<ToastItem, 'id' | 'duration'> & { duration?: number }) => number;
  dismiss: (id: number) => void;
}

let nextId = 1;

const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  push: (toast) => {
    const id = nextId++;
    set((state) => ({
      toasts: [...state.toasts, { duration: toast.tone === 'danger' ? 8000 : 5000, ...toast, id }].slice(-3),
    }));
    return id;
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

type ToastInput = Omit<ToastItem, 'id' | 'duration' | 'tone'> & { duration?: number };

/** Call from anywhere: `toast.success({ title: t('…') })`. */
export const toast = {
  success: (input: ToastInput) => useToastStore.getState().push({ ...input, tone: 'success' }),
  error: (input: ToastInput) => useToastStore.getState().push({ ...input, tone: 'danger' }),
  info: (input: ToastInput) => useToastStore.getState().push({ ...input, tone: 'info' }),
  dismiss: (id: number) => useToastStore.getState().dismiss(id),
};

const toneStyles: Record<ToastTone, { icon: typeof Info; classes: string }> = {
  success: { icon: CircleCheck, classes: 'text-success' },
  danger: { icon: CircleAlert, classes: 'text-danger' },
  info: { icon: Info, classes: 'text-info' },
};

function ToastView({ item }: { item: ToastItem }) {
  const t = useT();
  const remove = useToastStore((s) => s.dismiss);
  // Closing plays the exit animation first; the toast leaves the list when it ends.
  const [leaving, setLeaving] = useState(false);
  const dismiss = () => setLeaving(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setLeaving(true), item.duration);
    return () => window.clearTimeout(timer);
  }, [item.duration]);
  const { icon: Icon, classes } = toneStyles[item.tone];
  return (
    <div
      role={item.tone === 'danger' ? 'alert' : 'status'}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) remove(item.id);
      }}
      className={cn(
        'pointer-events-auto flex w-full items-start gap-3 rounded-lg border border-border-subtle bg-surface p-4 shadow-e3 sm:w-96',
        leaving ? 'animate-toast-out' : 'animate-toast-in',
      )}
    >
      <Icon aria-hidden className={cn('mt-0.5 size-5 shrink-0', classes)} />
      <div className="min-w-0 flex-1">
        <p className="text-body font-semibold text-ink-900">{item.title}</p>
        {item.description ? <p className="mt-0.5 text-caption text-ink-600">{item.description}</p> : null}
        {item.action ? (
          <button
            type="button"
            onClick={() => {
              item.action!.onClick();
              dismiss();
            }}
            className="mt-2 text-caption font-semibold text-brand-800 hover:underline"
          >
            {item.action.label}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('common.close')}
        className="-m-1 inline-flex size-8 items-center justify-center rounded-md text-ink-500 hover:bg-surface-sunken"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}

/** Mount once per root layout. */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-17 z-[60] flex flex-col items-center gap-2 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-0 sm:items-end max-md:[body:has([data-bottom-bar=cart])_&]:bottom-32 [body:has([data-bottom-bar=task])_&]:bottom-52"
    >
      {toasts.map((item) => (
        <ToastView key={item.id} item={item} />
      ))}
    </div>
  );
}
