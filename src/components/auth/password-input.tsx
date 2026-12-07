'use client';

import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useState } from 'react';
import { Input, type InputProps } from '@/components/ui/field';
import { useT } from '@/i18n/client';

/** Password field with a show/hide toggle (AU01 §10). Paste and password managers are allowed. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, 'type' | 'trailing'>>(
  function PasswordInput(props, ref) {
    const t = useT();
    const [visible, setVisible] = useState(false);
    return (
      <Input
        ref={ref}
        type={visible ? 'text' : 'password'}
        spellCheck={false}
        autoCapitalize="none"
        {...props}
        trailing={
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-pressed={visible}
            aria-label={t('auth.showPassword')}
            className="-mr-1 inline-flex size-9 items-center justify-center rounded-md text-ink-600 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600"
          >
            {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          </button>
        }
      />
    );
  },
);
