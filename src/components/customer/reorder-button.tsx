'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { CART_KEY } from '@/lib/customer/cart';
import { reorder } from '@/lib/customer/checkout';
import { customerErrorMessage } from '@/lib/customer/errors';
import { useHref, useT } from '@/i18n/client';

/** Puts a finished order's items back in the cart and opens the cart. */
export function ReorderButton({
  orderId,
  restaurant,
  ...props
}: { orderId: string; restaurant: string } & Pick<ButtonProps, 'variant' | 'size' | 'className'>) {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      queryClient.setQueryData(CART_KEY, await reorder(orderId));
      toast.success({ title: t('customer.order.reordered') });
      router.push(href('/cart'));
    } catch (err) {
      toast.error({ title: customerErrorMessage(t, err) });
      setBusy(false);
    }
  }

  return (
    <Button {...props} loading={busy} onClick={() => void run()}>
      {t('customer.order.reorder')}
      <span className="sr-only">: {restaurant}</span>
    </Button>
  );
}
