'use client';

import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { translateDynamic } from '@/i18n/translate';
import { useT } from '@/i18n/client';
import type { Schemas } from '@/lib/api/client';
import { cn } from '@/lib/cn';
import { ApiImage } from '@/lib/customer/api-image';
import { ACCEPTED_IMAGES, uploadErrorCode, type Media, type UploadStage } from '@/lib/merchant/media';

type Image = Schemas['Image'];
export type ImageValue = { mediaId: string | null; image: Image | null };

const SHAPE = {
  square: 'aspect-square w-40',
  wide: 'aspect-[16/9] w-full max-w-md',
  portrait: 'aspect-[4/5] w-40',
} as const;

/**
 * Preview, choose, replace and remove one image. `upload` decides whose image it is (a restaurant's
 * or the platform's); the parent saves `mediaId` with the rest of its form.
 */
export function ImageField({
  id,
  label,
  hint,
  value,
  url,
  shape = 'wide',
  required,
  disabled,
  upload,
  onChange,
  onBusyChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: Image | null;
  /** An image hosted elsewhere, shown while there is no uploaded one. */
  url?: string | null;
  shape?: keyof typeof SHAPE;
  /** Can be replaced but not removed. */
  required?: boolean;
  disabled?: boolean;
  upload: (file: File, onStage: (stage: UploadStage) => void) => Promise<Media>;
  onChange: (v: ImageValue) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const [stage, setStage] = useState<UploadStage | null>(null);
  const shown = !!value || !!url;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function pick(file: File | undefined) {
    if (!file) return;
    onBusyChange?.(true);
    try {
      const media = await upload(file, (s) => alive.current && setStage(s));
      // A dialog closed in the meantime must not change the next form.
      if (alive.current) onChange({ mediaId: media.id, image: media.variants });
    } catch (err) {
      if (alive.current) toast.error({ title: translateDynamic(t, `merchant.upload.${uploadErrorCode(err)}`, t('merchant.upload.UPLOAD_FAILED')) });
    } finally {
      onBusyChange?.(false);
      if (alive.current) setStage(null);
      if (ref.current) ref.current.value = '';
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-body font-semibold text-ink-900">
        {label}
        {required ? (
          <span aria-hidden className="text-danger-ink">
            {' '}
            *
          </span>
        ) : null}
      </p>
      <div className={cn('overflow-hidden rounded-lg border border-border-subtle bg-surface-sunken', SHAPE[shape])}>
        {value ? (
          <ApiImage image={value} size="card" alt="" className="size-full object-cover" />
        ) : url ? (
          // eslint-disable-next-line @next/next/no-img-element -- an external image, any origin
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center text-ink-500">
            <ImagePlus aria-hidden className="size-8" />
          </div>
        )}
      </div>
      <input
        ref={ref}
        id={id}
        type="file"
        tabIndex={-1}
        aria-label={label}
        accept={ACCEPTED_IMAGES.join(',')}
        className="sr-only"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      <div className="flex flex-wrap gap-2" aria-live="polite">
        <Button type="button" variant="outline" size="sm" disabled={disabled} loading={!!stage} onClick={() => ref.current?.click()}>
          {stage ? t(`merchant.upload.stage.${stage}`) : shown ? t('merchant.profile.changeImage') : t('merchant.profile.addImage')}
        </Button>
        {shown && !stage && !required ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            className="text-danger-ink"
            onClick={() => onChange({ mediaId: null, image: null })}
          >
            <Trash2 aria-hidden />
            {t('merchant.profile.removeImage')}
          </Button>
        ) : null}
      </div>
      {hint ? <p className="text-caption text-ink-600">{hint}</p> : null}
    </div>
  );
}
