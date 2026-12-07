'use client';

import {
  createContext,
  forwardRef,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ChevronDown, CircleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Form controls (docs/frontend-ui-design/02 §2.2). Height 44 px; `size="lg"` (48 px) on customer and driver screens. */

interface FieldContextValue {
  id: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
}
const FieldContext = createContext<FieldContextValue | null>(null);

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  /** Shown after the label for optional fields, e.g. t('common.optional'). */
  optionalText?: string;
  className?: string;
  /** Override the generated id. */
  id?: string;
  children: ReactNode;
}

/** Label + control + hint + error, wired with aria-describedby and aria-invalid. */
export function Field({ label, hint, error, required, optionalText, className, id, children }: FieldProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <FieldContext.Provider value={{ id: fieldId, describedBy, invalid: !!error, required: !!required }}>
      <div className={cn('flex flex-col gap-1.5', className)}>
        <label htmlFor={fieldId} className="text-caption font-semibold text-ink-900">
          {label}
          {required ? (
            <span aria-hidden className="ml-0.5 text-danger">
              *
            </span>
          ) : optionalText ? (
            <span className="ml-1 font-normal text-ink-500">({optionalText})</span>
          ) : null}
        </label>
        {children}
        {error ? (
          <p id={errorId} className="flex items-center gap-1 text-caption text-danger-ink">
            <CircleAlert aria-hidden className="size-4 shrink-0" />
            {error}
          </p>
        ) : null}
        {hint ? (
          <p id={hintId} className="text-caption text-ink-500">
            {hint}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

function useFieldProps(props: { id?: string; required?: boolean; 'aria-invalid'?: unknown; 'aria-describedby'?: string }) {
  const ctx = useContext(FieldContext);
  return {
    id: props.id ?? ctx?.id,
    required: props.required ?? ctx?.required,
    'aria-invalid': (props['aria-invalid'] as boolean | undefined) ?? (ctx?.invalid || undefined),
    'aria-describedby': props['aria-describedby'] ?? ctx?.describedBy,
  };
}

const controlBase =
  'w-full rounded-md border border-border-strong bg-surface px-3 text-body text-ink-900 placeholder:text-ink-500 transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand-600 focus-visible:border-brand-600 disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-500 aria-[invalid=true]:border-danger';

const controlHeight = { md: 'h-11', lg: 'h-12 text-body-lg' } as const;

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  size?: keyof typeof controlHeight;
  /** Icon or text inside the left edge (e.g. a search icon). */
  leading?: ReactNode;
  trailing?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, size = 'md', leading, trailing, ...props },
  ref,
) {
  const field = useFieldProps(props);
  const input = (
    <input
      ref={ref}
      className={cn(controlBase, controlHeight[size], leading && 'pl-10', trailing && 'pr-10', className)}
      {...props}
      {...field}
    />
  );
  if (!leading && !trailing) return input;
  return (
    <div className="relative">
      {leading ? (
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-500 [&_svg]:size-5">
          {leading}
        </span>
      ) : null}
      {input}
      {trailing ? (
        <span className="absolute inset-y-0 right-3 flex items-center text-ink-500 [&_svg]:size-5">{trailing}</span>
      ) : null}
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, rows = 4, ...props }, ref) {
    const field = useFieldProps(props);
    return <textarea ref={ref} rows={rows} className={cn(controlBase, 'py-2.5', className)} {...props} {...field} />;
  },
);

export interface NativeSelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  size?: keyof typeof controlHeight;
}

/** Native select: best on mobile and fully accessible; use for short option lists. */
export const NativeSelect = forwardRef<HTMLSelectElement, NativeSelectProps>(function NativeSelect(
  { className, size = 'md', children, ...props },
  ref,
) {
  const field = useFieldProps(props);
  return (
    <div className="relative">
      <select
        ref={ref}
        className={cn(controlBase, controlHeight[size], 'appearance-none pr-10', className)}
        {...props}
        {...field}
      >
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-ink-500" />
    </div>
  );
});
