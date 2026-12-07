import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';

const tones = {
  info: { classes: 'bg-info-tint text-info-ink border-info/30', icon: Info },
  success: { classes: 'bg-success-tint text-success-ink border-success/30', icon: CircleCheck },
  warning: { classes: 'bg-warning-tint text-warning-ink border-warning/30', icon: TriangleAlert },
  danger: { classes: 'bg-danger-tint text-danger-ink border-danger/30', icon: CircleAlert },
} as const;

export interface AlertProps {
  tone?: keyof typeof tones;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Inline message banner (02 §2.6). Danger alerts are announced immediately. */
export function Alert({ tone = 'info', title, children, action, className }: AlertProps) {
  const { classes, icon: Icon } = tones[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex items-start gap-3 rounded-md border p-4', classes, className)}
    >
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1 text-body">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={title ? 'mt-0.5' : undefined}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
