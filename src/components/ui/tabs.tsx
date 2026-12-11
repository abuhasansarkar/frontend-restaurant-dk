'use client';

import { Tabs as TabsPrimitive } from 'radix-ui';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/cn';

/** Tabs (02 §2.8): underline style, arrow-key navigation from Radix. */
export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn('flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border-subtle [scrollbar-width:none]', className)}
      {...props}
    />
  );
}

/** `noPanel`: the tabs filter content below instead of switching `TabsContent` panels, so there is nothing to control. */
export function TabsTrigger({ className, noPanel, ...props }: ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & { noPanel?: boolean }) {
  return (
    <TabsPrimitive.Trigger
      {...(noPanel ? { 'aria-controls': undefined } : {})}
      className={cn(
        '-mb-px inline-flex h-11 items-center gap-2 border-b-2 border-transparent px-3 text-body font-medium whitespace-nowrap text-ink-600 hover:text-ink-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 data-[state=active]:border-brand-700 data-[state=active]:font-semibold data-[state=active]:text-ink-900',
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn('pt-5 focus-visible:outline-none data-[state=active]:animate-rise-in', className)} {...props} />;
}
