'use client';

import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Phone } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { SheetContent } from '@/components/ui/dialog';
import { Field, NativeSelect } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { useMerchant } from '@/components/shell/merchant-area';
import { api } from '@/lib/api/client';
import { nameOf } from '@/lib/customer/localized';
import { formatMoney, formatPhone } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { itemState, useMerchantMenu, type MenuItem } from '@/lib/merchant/menu';
import { refreshOrders, type MerchantOrder } from '@/lib/merchant/orders';
import type { MessageKey } from '@/i18n/translate';
import { useLocale, useT } from '@/i18n/client';

const CHANGEABLE = new Set<MerchantOrder['status']>(['placed', 'accepted', 'preparing', 'ready']);
const ONLINE = new Set(['card_online', 'mobilepay']);

/** From placement until the food leaves, and not once it was paid at the counter (F34). */
export const canChangeOrder = (o: MerchantOrder) => CHANGEABLE.has(o.status) && !!o.payment && (ONLINE.has(o.payment.method) || o.payment.status === 'unpaid');

const ERRORS: Partial<Record<string, MessageKey>> = {
  ORDER_NOT_CHANGEABLE: 'merchant.change.errors.notChangeable',
  ORDER_ALREADY_PAID: 'merchant.change.errors.alreadyPaid',
  ORDER_CHANGE_EMPTY: 'merchant.change.errors.empty',
  REPLACEMENT_UNAVAILABLE: 'merchant.change.errors.replacement',
  CUSTOMER_AGREEMENT_REQUIRED: 'merchant.change.errors.agreement',
};

type Edit = { qty: number; itemId?: string; variantId?: string };

/** F34: something ran out. Take it off, lower the number, or put another dish in its place. */
export function OrderChangeSheet({ order: o, onDone }: { order: MerchantOrder; onDone: () => void }) {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { rid } = useMerchant();
  const menu = useMerchantMenu(rid);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // What may take a line's place: on the menu now, for this kind of order, no higher age limit.
  const choices = useMemo(
    () =>
      (menu.data?.categories ?? []).flatMap((c) =>
        c.items.filter(
          (i) => itemState(i) === 'available' && (o.fulfilment === 'delivery' ? i.deliveryAllowed : i.pickupAllowed) && (i.minAge ?? 0) <= (o.minAge ?? 0),
        ),
      ),
    [menu.data, o.fulfilment, o.minAge],
  );
  const byId = useMemo(() => new Map(choices.map((i) => [i.id, i])), [choices]);

  const changed = o.items.flatMap((line) => {
    const edit = edits[line.id];
    if (!edit) return [];
    if (edit.itemId) return [{ line, edit }];
    return edit.qty < line.qty ? [{ line, edit }] : [];
  });
  const replacing = changed.some((c) => c.edit.itemId);
  const left = o.items.reduce((n, line) => n + (edits[line.id]?.itemId ? line.qty : (edits[line.id]?.qty ?? line.qty)), 0);
  /** Before any coupon; the server works out the exact amount. */
  const less = changed.reduce((sum, { line, edit }) => {
    if (!edit.itemId) return sum + line.unitPriceOre * (line.qty - edit.qty);
    const price = priceOf(byId.get(edit.itemId), edit.variantId);
    return sum + Math.max(0, line.unitPriceOre - (price ?? line.unitPriceOre)) * line.qty;
  }, 0);
  const online = !!o.payment && ONLINE.has(o.payment.method);

  const patch = (id: string, value: Edit) => setEdits((prev) => ({ ...prev, [id]: value }));

  async function submit() {
    if (!changed.length) return setError(t('merchant.change.errors.nothing'));
    if (left === 0) return setError(t('merchant.change.errors.empty'));
    if (replacing && !agreed) return setError(t('merchant.change.errors.agreement'));
    setBusy(true);
    setError(null);
    try {
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/changes', {
        params: { path: { restaurantId: rid, orderId: o.id } },
        body: {
          version: o.version,
          customerAgreed: replacing && agreed,
          items: changed.map(({ line, edit }) =>
            edit.itemId
              ? { orderItemId: line.id, replacement: { itemId: edit.itemId, ...(edit.variantId ? { variantId: edit.variantId } : {}) } }
              : { orderItemId: line.id, qty: edit.qty },
          ),
        },
      });
      toast.success({ title: t('merchant.change.done', { number: o.orderNumber }) });
      onDone();
    } catch (err) {
      setError(merchantErrorMessage(t, err, ERRORS));
    } finally {
      setBusy(false);
      refreshOrders(queryClient, rid);
    }
  }

  return (
    <SheetContent
      title={t('merchant.change.title', { number: o.orderNumber })}
      description={t('merchant.change.body')}
      footer={
        <Button block size="lg" loading={busy} disabled={!changed.length} onClick={() => void submit()}>
          {t('merchant.change.save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <FormError message={error} />
        <ul className="flex flex-col gap-3">
          {o.items.map((line) => {
            const edit = edits[line.id] ?? { qty: line.qty };
            const replacement = edit.itemId ? byId.get(edit.itemId) : undefined;
            const name = nameOf(locale, line);
            return (
              <li key={line.id} className="flex flex-col gap-3 rounded-md border border-border-subtle p-4">
                <p className="font-semibold text-ink-900">
                  {line.qty} × {name}
                  {line.variant ? ` (${nameOf(locale, line.variant)})` : ''}
                </p>
                <Field label={t('merchant.change.whatToDo', { item: name })}>
                  <NativeSelect
                    value={edit.itemId ? 'replace' : String(edit.qty)}
                    onChange={(e) =>
                      patch(
                        line.id,
                        e.target.value === 'replace'
                          ? { qty: line.qty, itemId: choices.find((c) => c.id !== line.itemId)?.id }
                          : { qty: Number(e.target.value) },
                      )
                    }
                  >
                    <option value={line.qty}>{t('merchant.change.keep')}</option>
                    {Array.from({ length: line.qty - 1 }, (_, i) => line.qty - 1 - i).map((n) => (
                      <option key={n} value={n}>
                        {t('merchant.change.onlyQty', { n })}
                      </option>
                    ))}
                    <option value={0}>{t('merchant.change.remove')}</option>
                    {!line.combo && choices.some((c) => c.id !== line.itemId) ? <option value="replace">{t('merchant.change.replace')}</option> : null}
                  </NativeSelect>
                </Field>
                {edit.itemId ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={t('merchant.change.with')} required>
                      <NativeSelect value={edit.itemId} onChange={(e) => patch(line.id, { qty: line.qty, itemId: e.target.value })}>
                        {choices
                          .filter((c) => c.id !== line.itemId)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {nameOf(locale, c)} · {formatMoney(priceOf(c) ?? 0, locale)}
                            </option>
                          ))}
                      </NativeSelect>
                    </Field>
                    {replacement && replacement.variants.length ? (
                      <Field label={t('merchant.change.variant')} required>
                        <NativeSelect
                          value={edit.variantId ?? defaultVariant(replacement)?.id}
                          onChange={(e) => patch(line.id, { ...edit, variantId: e.target.value })}
                        >
                          {replacement.variants.map((v) => (
                            <option key={v.id} value={v.id}>
                              {nameOf(locale, v)} · {formatMoney(v.priceOre, locale)}
                            </option>
                          ))}
                        </NativeSelect>
                      </Field>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        {replacing ? (
          <div className="flex flex-col gap-3 rounded-md bg-warning-tint p-4">
            {o.contact.phone ? (
              <a
                href={`tel:${o.contact.phone}`}
                className="inline-flex items-center gap-2 self-start font-semibold text-ink-900 underline-offset-4 hover:underline"
              >
                <Phone aria-hidden className="size-4" />
                {formatPhone(o.contact.phone)}
              </a>
            ) : null}
            <Checkbox
              checked={agreed}
              onCheckedChange={(v) => setAgreed(v === true)}
              label={t('merchant.change.agreed')}
              description={t('merchant.change.agreedHint')}
            />
          </div>
        ) : null}
        {changed.length ? (
          <Alert tone="info">
            {less
              ? t(online ? 'merchant.change.previewRefund' : 'merchant.change.previewLower', { amount: formatMoney(less, locale) })
              : t('merchant.change.previewSame')}
          </Alert>
        ) : null}
      </div>
    </SheetContent>
  );
}

const defaultVariant = (item: MenuItem) => item.variants.find((v) => v.isDefault) ?? item.variants[0];

function priceOf(item: MenuItem | undefined, variantId?: string): number | null {
  if (!item) return null;
  const variant = item.variants.find((v) => v.id === variantId) ?? defaultVariant(item);
  return variant?.priceOre ?? item.basePriceOre;
}
