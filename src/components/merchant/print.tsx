'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { api, type Schemas } from '@/lib/api/client';
import { formatDate, formatMoney, formatTime } from '@/lib/format';
import { useMerchantOrder, useMerchantRestaurant, type MerchantOrderDetail } from '@/lib/merchant/orders';
import { translateDynamic } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';

type Ticket = Schemas['KitchenTicket'];
export type PrintKind = 'kitchen' | 'slip';

/** Only the ticket prints, on an 80 mm roll; the shell around the preview is hidden. */
const PRINT_CSS = `
@page { size: 80mm auto; margin: 0; }
@media print {
  body * { visibility: hidden !important; }
  [data-print], [data-print] * { visibility: visible !important; }
  [data-print] { position: absolute; left: 0; top: 0; width: 80mm; padding: 3mm; box-shadow: none !important; border: 0 !important; }
}`;

const printedKey = (oid: string, kind: PrintKind) => `rdk.printed.${oid}.${kind}`;
const subscribe = (cb: () => void) => {
  window.addEventListener('storage', cb);
  window.addEventListener('afterprint', cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener('afterprint', cb);
  };
};

/** Opens the print page in a small window that prints itself; falls back to this tab when pop-ups are blocked. */
export function usePrintOrder() {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const { rid } = useMerchant();
  /** `stay`: when the pop-up is blocked, only say so (auto-print must not leave the board). */
  return (oid: string, kind: PrintKind, stay = false) => {
    const url = href(`/merchant/${rid}/orders/${oid}/print?type=${kind}&auto=1`);
    const win = window.open(url, '_blank', 'popup,width=420,height=720');
    if (!win) {
      toast.info({ title: t('merchant.print.popupBlocked') });
      if (!stay) router.push(url);
    }
  };
}

/** `/merchant/[rid]/orders/[orderId]/print?type=kitchen|slip` (P05). */
export function PrintPage() {
  const t = useT();
  const { orderId } = useParams<{ orderId: string }>();
  const params = useSearchParams();
  const kind: PrintKind = params.get('type') === 'slip' ? 'slip' : 'kitchen';
  const auto = params.get('auto') === '1';
  const { rid } = useMerchant();
  const order = useMerchantOrder(rid, orderId);
  const restaurant = useMerchantRestaurant(rid);
  const ticket = useQuery({
    queryKey: ['merchant', rid, 'ticket', orderId],
    queryFn: async () =>
      (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/kitchen/orders/{orderId}/ticket', { params: { path: { restaurantId: rid, orderId } } }))
        .data!,
    enabled: kind === 'kitchen',
  });
  const printed = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(printedKey(orderId, kind)),
    () => null,
  );
  const ready = kind === 'kitchen' ? !!ticket.data : !!order.data && !!restaurant.data;

  useEffect(() => {
    const mark = () => localStorage.setItem(printedKey(orderId, kind), new Date().toISOString());
    window.addEventListener('beforeprint', mark);
    return () => window.removeEventListener('beforeprint', mark);
  }, [orderId, kind]);

  useEffect(() => {
    if (!auto || !ready) return;
    const close = () => window.opener && window.close();
    window.addEventListener('afterprint', close, { once: true });
    const timer = setTimeout(() => window.print(), 300);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('afterprint', close);
    };
  }, [auto, ready]);

  const error = kind === 'kitchen' ? ticket.error : (order.error ?? restaurant.error);
  return (
    <div className="flex flex-col gap-6">
      <style>{PRINT_CSS}</style>
      <PageHeader
        className="mb-0"
        title={t(kind === 'kitchen' ? 'merchant.print.kitchenTitle' : 'merchant.print.slipTitle')}
        description={t('merchant.print.intro')}
        actions={
          <Button onClick={() => window.print()} disabled={!ready}>
            <Printer aria-hidden />
            {t('merchant.order.print')}
          </Button>
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={() => void (kind === 'kitchen' ? ticket.refetch() : order.refetch())} />
      ) : !ready ? (
        <Skeleton className="h-96 w-[80mm] rounded-md" />
      ) : (
        <div
          data-print
          className="w-[80mm] max-w-full rounded-md border border-border-subtle bg-white p-4 font-mono text-[13px] leading-snug text-black shadow-e1"
        >
          {printed ? <p className="mb-2 text-center font-bold">*** {t('merchant.print.reprint')} ***</p> : null}
          {kind === 'kitchen' ? <KitchenTicket ticket={ticket.data!} /> : <CustomerSlip order={order.data!} restaurant={restaurant.data!} />}
        </div>
      )}
    </div>
  );
}

const Rule = () => <hr className="my-2 border-t border-dashed border-black" />;

function KitchenTicket({ ticket: k }: { ticket: Ticket }) {
  const t = useT();
  const locale = useLocale();
  const contains = k.allergens.filter((a) => a.level === 'contains');
  const may = k.allergens.filter((a) => a.level === 'may_contain');
  const allergen = (code: string) => translateDynamic(t, `kitchen.allergens.${code}`, code);
  const count = k.items.reduce((n, i) => n + i.qty, 0);
  return (
    <div>
      <p className="flex justify-between text-[18px] font-bold">
        <span>{k.orderNumber}</span>
        <span>{t(k.fulfilment === 'delivery' ? 'merchant.print.delivery' : 'merchant.print.pickup').toUpperCase()}</span>
      </p>
      {k.dueAt ? <p className="font-bold">{t('merchant.print.readyBy', { time: formatTime(k.dueAt, locale) })}</p> : null}
      {k.scheduledFor ? <p>{t('merchant.print.scheduled', { time: `${formatDate(k.scheduledFor, locale)} ${formatTime(k.scheduledFor, locale)}` })}</p> : null}
      <p>{t('merchant.print.received', { time: formatTime(k.placedAt, locale) })}</p>
      <Rule />
      <ul className="flex flex-col gap-1">
        {k.items.map((i) => (
          <li key={i.id}>
            <p className="font-bold">
              {i.qty} × {i.name}
              {i.variant ? ` (${i.variant.name})` : ''}
            </p>
            {i.modifiers.length ? <p className="pl-4">{i.modifiers.map((m) => m.name).join(', ')}</p> : null}
            {i.components.map((c, n) => (
              <p key={n} className="pl-4">
                {c.slot}: {c.qty > 1 ? `${c.qty} × ` : ''}
                {c.name}
                {c.variant ? ` (${c.variant.name})` : ''}
              </p>
            ))}
            {i.note ? <p className="pl-4 font-bold">→ {i.note}</p> : null}
          </li>
        ))}
      </ul>
      <Rule />
      {k.note ? <p className="font-bold">{t('merchant.print.note', { note: k.note })}</p> : null}
      {contains.length ? (
        <p className="mt-1 bg-black px-1 font-bold text-white">
          ** {t('merchant.print.allergy')}: {contains.map((a) => allergen(a.code)).join(', ')} **
        </p>
      ) : (
        <p className="mt-1">** {t('merchant.print.allergy')}: — **</p>
      )}
      {may.length ? (
        <p>
          {t('kitchen.mayContain')}: {may.map((a) => allergen(a.code)).join(', ')}
        </p>
      ) : null}
      <p className="mt-2">{t('merchant.print.itemCount', { count })}</p>
    </div>
  );
}

type Restaurant = NonNullable<ReturnType<typeof useMerchantRestaurant>['data']>;

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <p className={`flex justify-between gap-2 ${bold ? 'font-bold' : ''}`}>
      <span>{label}</span>
      <span className="tnum shrink-0">{value}</span>
    </p>
  );
}

function CustomerSlip({ order: o, restaurant: r }: { order: MerchantOrderDetail; restaurant: Restaurant }) {
  const t = useT();
  const locale = useLocale();
  const money = (ore: number) => formatMoney(ore, locale);
  const a = o.address;
  const p = o.payment;
  const unpaid = !p || (p.amountPaidOre ?? 0) < (p.amountDueOre ?? o.totalOre);
  return (
    <div>
      <p className="text-[16px] font-bold">{r.name}</p>
      {r.address ? (
        <p>
          {r.address.street}, {r.address.postcode} {r.address.city}
        </p>
      ) : null}
      {r.phone ? <p>{r.phone}</p> : null}
      <Rule />
      <p className="font-bold">{t('merchant.print.slipHeading')}</p>
      <p>
        {t('merchant.print.orderLine', { number: o.orderNumber, date: formatDate(o.createdAt, locale) })} · {formatTime(o.createdAt, locale)}
      </p>
      <p>{t(o.fulfilment === 'delivery' ? 'merchant.print.delivery' : 'merchant.print.pickup')}</p>
      <Rule />
      {o.items.map((i) => (
        <div key={i.id}>
          <Line
            label={`${i.qty} ${(locale === 'en' && i.nameEn) || i.nameDa}${i.variant ? ` (${(locale === 'en' && i.variant.nameEn) || i.variant.nameDa})` : ''}`}
            value={money(i.lineTotalOre)}
          />
          {i.options.length ? <p className="pl-4">{i.options.map((x) => (locale === 'en' && x.nameEn) || x.nameDa).join(', ')}</p> : null}
        </div>
      ))}
      <Rule />
      {o.deliveryFeeOre ? <Line label={t('merchant.print.deliveryFee')} value={money(o.deliveryFeeOre)} /> : null}
      {o.serviceFeeOre ? <Line label={t('merchant.print.serviceFee')} value={money(o.serviceFeeOre)} /> : null}
      {o.discountOre ? <Line label={t('merchant.print.discount')} value={money(0 - o.discountOre)} /> : null}
      <Line label={t('merchant.print.commission')} value={money(0)} />
      <Line label={t('merchant.print.total').toUpperCase()} value={money(o.totalOre)} bold />
      <Line label={t('merchant.print.vat')} value={money(Math.round(o.totalOre * 0.2))} />
      <Rule />
      <p>{t('merchant.print.payment', { method: translateDynamic(t, `method.${p?.method ?? ''}`, p?.method ?? '—') })}</p>
      <p className="font-bold">{unpaid ? t('merchant.print.unpaid') : t('merchant.print.paid')}</p>
      {(p?.amountRefundedOre ?? 0) > 0 ? <Line label={t('merchant.print.refunded')} value={money(0 - p!.amountRefundedOre)} /> : null}
      <Rule />
      <p>{o.contact.name}</p>
      {a ? (
        <p>
          {a.street} {a.houseNo}
          {a.floor || a.door ? `, ${[a.floor ? `${a.floor}.` : null, a.door].filter(Boolean).join(' ')}` : ''}, {a.postcode} {a.city}
        </p>
      ) : null}
      {o.note ? <p>{t('merchant.print.note', { note: o.note })}</p> : null}
      <p className="mt-2 text-center">{t('merchant.print.notReceipt')}</p>
    </div>
  );
}
