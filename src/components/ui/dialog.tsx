'use client';

import { Dialog as DialogPrimitive } from 'radix-ui';
import { X } from 'lucide-react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n/client';

/** Modal dialog and side sheet (02 §2.7), built on Radix for focus trap, Esc and aria; they animate in and out. */

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

const overlayClasses = 'fixed inset-0 z-40 bg-ink-900/50 backdrop-blur-[2px] data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out';

interface ContentProps extends Omit<ComponentPropsWithoutRef<typeof DialogPrimitive.Content>, 'title'> {
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  /** Hide the visible title (still read by screen readers). */
  hideTitle?: boolean;
}

function CloseButton() {
  const t = useT();
  return (
    <DialogPrimitive.Close
      aria-label={t('common.close')}
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-ink-600 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600"
    >
      <X aria-hidden className="size-5" />
    </DialogPrimitive.Close>
  );
}

function Header({ title, description, hideTitle }: Pick<ContentProps, 'title' | 'description' | 'hideTitle'>) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className={cn('min-w-0 pt-2', hideTitle && 'sr-only')}>
        <DialogPrimitive.Title className="text-h3 font-semibold text-ink-900">{title}</DialogPrimitive.Title>
        {description ? <DialogPrimitive.Description className="mt-1 text-body text-ink-600">{description}</DialogPrimitive.Description> : null}
      </div>
      <CloseButton />
    </div>
  );
}

const sizes = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' } as const;

export function DialogContent({
  title,
  description,
  footer,
  hideTitle,
  className,
  children,
  size = 'md',
  ...props
}: ContentProps & { size?: keyof typeof sizes }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlayClasses} />
      <DialogPrimitive.Content
        {...(description ? {} : { 'aria-describedby': undefined })}
        className={cn(
          'fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl bg-surface shadow-e3 focus:outline-none data-[state=open]:animate-dialog-in data-[state=closed]:animate-dialog-out',
          sizes[size],
          className,
        )}
        {...props}
      >
        <div className="px-6 pt-4">
          <Header title={title} description={description} hideTitle={hideTitle} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer ? <div className="flex flex-col-reverse gap-2 border-t border-border-subtle px-6 py-4 sm:flex-row sm:justify-end">{footer}</div> : null}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

/** Side sheet: right on desktop, bottom on mobile (`side="bottom"`), left for nav drawers. */
export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

const sides = {
  right: 'inset-y-0 right-0 h-full w-full max-w-md rounded-l-xl data-[state=open]:animate-sheet-in-right data-[state=closed]:animate-sheet-out-right',
  left: 'inset-y-0 left-0 h-full w-[85%] max-w-xs rounded-r-xl data-[state=open]:animate-sheet-in-left data-[state=closed]:animate-sheet-out-left',
  bottom: 'inset-x-0 bottom-0 max-h-[90dvh] w-full rounded-t-xl data-[state=open]:animate-sheet-in-bottom data-[state=closed]:animate-sheet-out-bottom',
} as const;

export function SheetContent({
  title,
  description,
  footer,
  hideTitle,
  className,
  children,
  side = 'right',
  ...props
}: ContentProps & { side?: keyof typeof sides }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlayClasses} />
      <DialogPrimitive.Content
        className={cn('fixed z-50 flex flex-col bg-surface shadow-e3 focus:outline-none', sides[side], className)}
        {...(description ? {} : { 'aria-describedby': undefined })}
        {...props}
      >
        <div className="px-5 pt-3">
          <Header title={title} description={description} hideTitle={hideTitle} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex gap-2 border-t border-border-subtle px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
