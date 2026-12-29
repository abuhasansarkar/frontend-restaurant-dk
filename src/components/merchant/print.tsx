'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { api, type Schemas } from '@/lib/api/client';
import { formatDate, formatMoney, formatTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { encodeTicket, type TicketLine } from '@/lib/merchant/escpos';
import { orderKey, restaurantKey, useMerchantOrder, useMerchantRestaurant, type MerchantOrderDetail } from '@/lib/merchant/orders';
import { getPrinterSettings, printBytes, PrinterError, usePrinterSettings } from '@/lib/merchant/thermal-printer';
import type { Locale } from '@/i18n/config';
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

/** A short reason a thermal print failed. */
export function printerErrorText(t: T, err: unknown) {
  return err instanceof PrinterError ? t(`merchant.printer.error.${err.code}`) : t('merchant.printer.error.write_failed');
}

/** Opens the print page in a small window that prints itself; falls back to this tab when pop-ups are blocked. */
export function usePrintOrder() {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const { rid } = useMerchant();
  const locale = useLocale();
  const queryClient = useQueryClient();

  /** Thermal printer set up on this device: fetch, encode and send without a window. */
  async function thermal(oid: string, kind: PrintKind) {
    const settings = getPrinterSettings();
    const reprint = !!localStorage.getItem(printedKey(oid, kind));
    let lines: TicketLine[];
    if (kind === 'kitchen') {
      const ticket = await queryClient.fetchQuery({
        queryKey: ['merchant', rid, 'ticket', oid],
        queryFn: async () =>
          (
            await api.GET('/api/v1/merchant/restaurants/{restaurantId}/kitchen/orders/{orderId}/ticket', {
              params: { path: { restaurantId: rid, orderId: oid } },
            })
          ).data!,
      });
      lines = kitchenLines(ticket, t, locale, reprint);
    } else {
      const [order, restaurant] = await Promise.all([
        queryClient.fetchQuery({
          queryKey: orderKey(rid, oid),
          queryFn: async () =>
            (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}', { params: { path: { restaurantId: rid, orderId: oid } } }))
              .data as unknown as MerchantOrderDetail,
        }),
        queryClient.fetchQuery({
          queryKey: restaurantKey(rid),
          queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}', { params: { path: { restaurantId: rid } } })).data!,
        }),
      ]);
      lines = slipLines(order, restaurant, t, locale, reprint);
    }
    await printBytes(encodeTicket(lines, settings.width), settings);
    localStorage.setItem(printedKey(oid, kind), new Date().toISOString());
  }

  /** `stay`: when the pop-up is blocked, only say so (auto-print must not leave the board). */
  return async (oid: string, kind: PrintKind, stay = false) => {
    if (getPrinterSettings().mode === 'escpos') {
      try {
        await thermal(oid, kind);
        toast.success({ title: t('merchant.printer.sent') });
        return;
      } catch (err) {
        // Printer off or unplugged: say why, then fall back to the print window.
        toast.error({ title: printerErrorText(t, err) });
      }
    }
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
  const locale = useLocale();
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
  const lines = !ready
    ? null
    : kind === 'kitchen'
      ? kitchenLines(ticket.data!, t, locale, !!printed)
      : slipLines(order.data!, restaurant.data!, t, locale, !!printed);
  const printer = usePrinterSettings();
  const [sending, setSending] = useState(false);

  async function printThermal() {
    if (!lines) return;
    setSending(true);
    try {
      await printBytes(encodeTicket(lines, printer.width), printer);
      localStorage.setItem(printedKey(orderId, kind), new Date().toISOString());
      window.dispatchEvent(new Event('storage'));
      toast.success({ title: t('merchant.printer.sent') });
    } catch (err) {
      toast.error({ title: printerErrorText(t, err) });
    } finally {
      setSending(false);
    }
  }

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
          <>
            {printer.mode === 'escpos' ? (
              <Button onClick={printThermal} disabled={!ready} loading={sending}>
                <Printer aria-hidden />
                {t('merchant.printer.printThermal')}
              </Button>
            ) : null}
            <Button variant={printer.mode === 'escpos' ? 'outline' : 'primary'} onClick={() => window.print()} disabled={!ready}>
              <Printer aria-hidden />
              {t('merchant.order.print')}
            </Button>
          </>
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
          <TicketPreview lines={lines!} />
        </div>
      )}
    </div>
  );
}

type T = ReturnType<typeof useT>;
type Restaurant = NonNullable<ReturnType<typeof useMerchantRestaurant>['data']>;

/** The kitchen ticket as lines (preview and thermal printer share them). */
export function kitchenLines(k: Ticket, t: T, locale: Locale, reprint = false): TicketLine[] {
  const contains = k.allergens.filter((a) => a.level === 'contains');
  const may = k.allergens.filter((a) => a.level === 'may_contain');
  const allergen = (code: string) => translateDynamic(t, `kitchen.allergens.${code}`, code);
  const count = k.items.reduce((n, i) => n + i.qty, 0);
  const lines: TicketLine[] = [];
  if (reprint) lines.push({ kind: 'text', text: `*** ${t('merchant.print.reprint')} ***`, bold: true, align: 'center' });
  lines.push({
    kind: 'pair',
    left: k.orderNumber,
    right: t(k.fulfilment === 'delivery' ? 'merchant.print.delivery' : 'merchant.print.pickup').toUpperCase(),
    bold: true,
    big: true,
  });
  if (k.dueAt) lines.push({ kind: 'text', text: t('merchant.print.readyBy', { time: formatTime(k.dueAt, locale) }), bold: true });
  if (k.scheduledFor)
    lines.push({ kind: 'text', text: t('merchant.print.scheduled', { time: `${formatDate(k.scheduledFor, locale)} ${formatTime(k.scheduledFor, locale)}` }) });
  lines.push({ kind: 'text', text: t('merchant.print.received', { time: formatTime(k.placedAt, locale) }) }, { kind: 'rule' });
  for (const i of k.items) {
    lines.push({ kind: 'text', text: `${i.qty} × ${i.name}${i.variant ? ` (${i.variant.name})` : ''}`, bold: true });
    if (i.modifiers.length) lines.push({ kind: 'text', text: i.modifiers.map((m) => m.name).join(', '), indent: true });
    for (const c of i.components) {
      lines.push({ kind: 'text', text: `${c.slot}: ${c.qty > 1 ? `${c.qty} × ` : ''}${c.name}${c.variant ? ` (${c.variant.name})` : ''}`, indent: true });
    }
    if (i.forName) lines.push({ kind: 'text', text: t('kitchen.forName', { name: i.forName }), indent: true });
    if (i.note) lines.push({ kind: 'text', text: `→ ${i.note}`, bold: true, indent: true });
  }
  lines.push({ kind: 'rule' });
  if (k.minAge) lines.push({ kind: 'text', text: t('merchant.print.age', { age: k.minAge }), bold: true });
  if (k.note) lines.push({ kind: 'text', text: t('merchant.print.note', { note: k.note }), bold: true });
  lines.push(
    contains.length
      ? { kind: 'text', text: `** ${t('merchant.print.allergy')}: ${contains.map((a) => allergen(a.code)).join(', ')} **`, bold: true, invert: true }
      : { kind: 'text', text: `** ${t('merchant.print.allergy')}: — **` },
  );
  if (may.length) lines.push({ kind: 'text', text: `${t('kitchen.mayContain')}: ${may.map((a) => allergen(a.code)).join(', ')}` });
  lines.push({ kind: 'gap' }, { kind: 'text', text: t('merchant.print.itemCount', { count }) });
  return lines;
}

/** The customer slip as lines. */
export function slipLines(o: MerchantOrderDetail, r: Restaurant, t: T, locale: Locale, reprint = false): TicketLine[] {
  const money = (ore: number) => formatMoney(ore, locale);
  const a = o.address;
  const p = o.payment;
  const unpaid = !p || (p.amountPaidOre ?? 0) < (p.amountDueOre ?? o.totalOre);
  const lines: TicketLine[] = [];
  if (reprint) lines.push({ kind: 'text', text: `*** ${t('merchant.print.reprint')} ***`, bold: true, align: 'center' });
  lines.push({ kind: 'text', text: r.name, bold: true, big: true });
  if (r.address) lines.push({ kind: 'text', text: `${r.address.street}, ${r.address.postcode} ${r.address.city}` });
  if (r.phone) lines.push({ kind: 'text', text: r.phone });
  lines.push(
    { kind: 'rule' },
    { kind: 'text', text: t('merchant.print.slipHeading'), bold: true },
    {
      kind: 'text',
      text: `${t('merchant.print.orderLine', { number: o.orderNumber, date: formatDate(o.createdAt, locale) })} · ${formatTime(o.createdAt, locale)}`,
    },
    { kind: 'text', text: t(o.fulfilment === 'delivery' ? 'merchant.print.delivery' : 'merchant.print.pickup') },
    { kind: 'rule' },
  );
  for (const i of o.items) {
    const name = (locale === 'en' && i.nameEn) || i.nameDa;
    const variant = i.variant ? ` (${(locale === 'en' && i.variant.nameEn) || i.variant.nameDa})` : '';
    lines.push({ kind: 'pair', left: `${i.qty} ${name}${variant}`, right: money(i.lineTotalOre) });
    if (i.forName) lines.push({ kind: 'text', text: t('kitchen.forName', { name: i.forName }), indent: true });
    if (i.options.length) lines.push({ kind: 'text', text: i.options.map((x) => (locale === 'en' && x.nameEn) || x.nameDa).join(', '), indent: true });
  }
  lines.push({ kind: 'rule' });
  if (o.deliveryFeeOre) lines.push({ kind: 'pair', left: t('merchant.print.deliveryFee'), right: money(o.deliveryFeeOre) });
  if (o.serviceFeeOre) lines.push({ kind: 'pair', left: t('merchant.print.serviceFee'), right: money(o.serviceFeeOre) });
  if (o.discountOre) lines.push({ kind: 'pair', left: t('merchant.print.discount'), right: money(0 - o.discountOre) });
  lines.push(
    { kind: 'pair', left: t('merchant.print.commission'), right: money(0) },
    { kind: 'pair', left: t('merchant.print.total').toUpperCase(), right: money(o.totalOre), bold: true },
    { kind: 'pair', left: t('merchant.print.vat'), right: money(Math.round(o.totalOre * 0.2)) },
    { kind: 'rule' },
    { kind: 'text', text: t('merchant.print.payment', { method: translateDynamic(t, `method.${p?.method ?? ''}`, p?.method ?? '—') }) },
    { kind: 'text', text: unpaid ? t('merchant.print.unpaid') : t('merchant.print.paid'), bold: true },
  );
  if ((p?.amountRefundedOre ?? 0) > 0) lines.push({ kind: 'pair', left: t('merchant.print.refunded'), right: money(0 - p!.amountRefundedOre) });
  lines.push({ kind: 'rule' }, { kind: 'text', text: o.contact.name });
  if (a) {
    const flat = a.floor || a.door ? `, ${[a.floor ? `${a.floor}.` : null, a.door].filter(Boolean).join(' ')}` : '';
    lines.push({ kind: 'text', text: `${a.street} ${a.houseNo}${flat}, ${a.postcode} ${a.city}` });
  }
  if (o.minAge) lines.push({ kind: 'text', text: t('merchant.print.age', { age: o.minAge }), bold: true });
  if (o.note) lines.push({ kind: 'text', text: t('merchant.print.note', { note: o.note }) });
  lines.push({ kind: 'gap' }, { kind: 'text', text: t('merchant.print.notReceipt'), align: 'center' });
  return lines;
}

/** Renders ticket lines like the paper roll (monospace, bold, double size, reverse). */
function TicketPreview({ lines }: { lines: TicketLine[] }) {
  return (
    <div>
      {lines.map((l, i) => {
        if (l.kind === 'rule') return <hr key={i} className="my-2 border-t border-dashed border-black" />;
        if (l.kind === 'gap') return <div key={i} className="h-2" />;
        if (l.kind === 'pair') {
          return (
            <p key={i} className={cn('flex justify-between gap-2', l.bold && 'font-bold', l.big && 'text-[18px]')}>
              <span>{l.left}</span>
              <span className="tnum shrink-0">{l.right}</span>
            </p>
          );
        }
        return (
          <p
            key={i}
            className={cn(
              l.bold && 'font-bold',
              l.big && 'text-[16px]',
              l.align === 'center' && 'text-center',
              l.indent && 'pl-4',
              l.invert && 'mt-1 bg-black px-1 text-white',
            )}
          >
            {l.text}
          </p>
        );
      })}
    </div>
  );
}
