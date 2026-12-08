import type { ReactNode } from 'react';
import { I18nExtend } from './client';
import { getStaffMessages } from './server';

/** Wraps a staff area so its client components can translate the staff namespaces. */
export async function StaffMessages({ children }: { children: ReactNode }) {
  return <I18nExtend messages={await getStaffMessages()}>{children}</I18nExtend>;
}
