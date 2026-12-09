'use client';

import { useRouter } from 'next/navigation';
import { Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { useSession } from '@/lib/auth/session';
import { useFavorites, useToggleFavorite } from '@/lib/customer/account';
import { customerErrorMessage } from '@/lib/customer/errors';
import { cn } from '@/lib/cn';
import { useHref, useT } from '@/i18n/client';

/** Heart toggle (C04 header, C13). Signed out, it links to sign-in and back. */
export function FavouriteButton({
  restaurantId,
  name,
  className,
  compact,
}: {
  restaurantId: string;
  name: string;
  className?: string;
  /** Icon only at every width (on cards). */
  compact?: boolean;
}) {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const session = useSession();
  const signedIn = session.data?.user.kind === 'person';
  const favorites = useFavorites(signedIn);
  const toggle = useToggleFavorite();
  const on = !!favorites.data?.some((f) => f.restaurantId === restaurantId);

  if (!signedIn) {
    return (
      <Button
        variant="outline"
        className={className}
        title={t('customer.favourites.signIn')}
        // The return path is read on click, so this needs no Suspense boundary for the URL.
        onClick={() => router.push(href(`/login?next=${encodeURIComponent(window.location.pathname.replace(/^\/en(?=\/|$)/, '') || '/')}`))}
      >
        <Heart aria-hidden />
        <span className={compact ? 'sr-only' : 'sr-only md:not-sr-only'}>{t('customer.favourites.add')}</span>
      </Button>
    );
  }
  return (
    <Button
      variant="outline"
      className={className}
      aria-pressed={on}
      disabled={toggle.isPending || favorites.isPending}
      onClick={() =>
        toggle.mutate(
          { restaurantId, on: !on },
          {
            onSuccess: () => toast.success({ title: t(on ? 'customer.favourites.removed' : 'customer.favourites.added', { name }) }),
            onError: (err) => toast.error({ title: customerErrorMessage(t, err) }),
          },
        )
      }
    >
      <Heart aria-hidden className={cn(on && 'fill-brand-600 text-brand-600')} />
      <span className={compact ? 'sr-only' : 'sr-only md:not-sr-only'}>{on ? t('customer.favourites.remove') : t('customer.favourites.add')}</span>
    </Button>
  );
}
