import type { HTMLAttributes, ReactNode } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Card (02 §2.5): white surface, radius-lg, subtle border, e1 shadow. */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-lg border border-border-subtle bg-surface shadow-e1', className)}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  description,
  actions,
  className,
  headingLevel: Heading = 'h2',
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  headingLevel?: 'h2' | 'h3';
}) {
  return (
    <div className={cn('flex items-start justify-between gap-4 px-5 pt-5', className)}>
      <div className="min-w-0">
        <Heading className="text-h3 font-semibold text-ink-900">{title}</Heading>
        {description ? <p className="mt-0.5 text-caption text-ink-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex items-center justify-end gap-2 border-t border-border-subtle px-5 py-4', className)}
      {...props}
    />
  );
}

export interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
  icon?: ReactNode;
  /** Change vs the comparison period, already formatted (e.g. "12 %"). */
  delta?: { text: string; direction: 'up' | 'down'; /** Whether this direction is good news. */ positive: boolean };
  /** Period described in words, e.g. "vs. last week". */
  comparison?: ReactNode;
  className?: string;
}

/** KPI tile (02 §2.5). The delta uses icon + sign + colour, never colour alone. */
export function StatCard({ label, value, icon, delta, comparison, className }: StatCardProps) {
  const Trend = delta?.direction === 'down' ? TrendingDown : TrendingUp;
  return (
    <Card className={cn('flex items-start gap-4 p-5', className)}>
      {icon ? (
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-800 [&_svg]:size-6">
          {icon}
        </span>
      ) : null}
      <div className="min-w-0">
        <p className="text-caption text-ink-600">{label}</p>
        <p className="tnum mt-1 text-h2 font-bold text-ink-900">{value}</p>
        {delta ? (
          <p className="mt-1 flex flex-wrap items-center gap-1 text-caption">
            <span
              className={cn(
                'inline-flex items-center gap-0.5 font-semibold',
                delta.positive ? 'text-success-ink' : 'text-danger-ink',
              )}
            >
              <Trend aria-hidden className="size-4" />
              {delta.direction === 'down' ? '−' : '+'}
              {delta.text}
            </span>
            {comparison ? <span className="text-ink-500">{comparison}</span> : null}
          </p>
        ) : null}
      </div>
    </Card>
  );
}
