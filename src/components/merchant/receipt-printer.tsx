'use client';

import { useState } from 'react';
import { Printer, Usb } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, NativeSelect } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { encodeTicket } from '@/lib/merchant/escpos';
import { BAUD_RATES, choosePrinterPort, printBytes, savePrinterSettings, serialSupported, usePrinterSettings } from '@/lib/merchant/thermal-printer';
import { useHydrated } from '@/lib/use-hydrated';
import { useT } from '@/i18n/client';
import { printerErrorText } from './print';

const hex = (n?: number) => (n === undefined ? '' : n.toString(16).padStart(4, '0').toUpperCase());

/**
 * M14 receipt printer (this device only): the browser print dialog, or ESC/POS straight to a
 * USB/serial thermal printer via Web Serial (Chrome or Edge on a computer).
 */
export function ReceiptPrinter({ className }: { className?: string }) {
  const t = useT();
  const hydrated = useHydrated();
  const settings = usePrinterSettings();
  const [busy, setBusy] = useState(false);
  const supported = hydrated && serialSupported();
  const chosen = !!settings.portChosen;

  async function choose() {
    try {
      await choosePrinterPort();
      toast.success({ title: t('merchant.printer.chosen') });
    } catch (err) {
      // Closing the chooser is not an error worth a toast.
      if ((err as Error)?.name !== 'NotFoundError') toast.error({ title: printerErrorText(t, err) });
    }
  }

  async function test() {
    setBusy(true);
    try {
      await printBytes(
        encodeTicket(
          [
            { kind: 'text', text: t('merchant.printer.testTitle'), bold: true, big: true, align: 'center' },
            { kind: 'rule' },
            { kind: 'text', text: 'Æ Ø Å æ ø å · é ü' },
            { kind: 'pair', left: '1 Margherita', right: '89,00 kr.' },
            { kind: 'pair', left: t('merchant.print.total').toUpperCase(), right: '89,00 kr.', bold: true },
            { kind: 'text', text: `** ${t('merchant.print.allergy')}: Gluten **`, bold: true, invert: true },
            { kind: 'rule' },
            { kind: 'text', text: t('merchant.printer.testBody', { width: settings.width }), align: 'center' },
          ],
          settings.width,
        ),
        settings,
      );
      toast.success({ title: t('merchant.printer.sent') });
    } catch (err) {
      toast.error({ title: printerErrorText(t, err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="receipt-printer" className={className}>
      <div className="flex items-start gap-3">
        <Printer aria-hidden className="mt-1 size-5 shrink-0 text-ink-500" />
        <div>
          <h2 id="receipt-printer" className="text-h3 font-bold text-ink-900">
            {t('merchant.printer.title')}
          </h2>
          <p className="text-body text-ink-600">{t('merchant.printer.intro')}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('merchant.printer.mode')}>
          <NativeSelect value={settings.mode} onChange={(e) => savePrinterSettings({ mode: e.target.value as 'browser' | 'escpos' })}>
            <option value="browser">{t('merchant.printer.modeBrowser')}</option>
            <option value="escpos" disabled={!supported}>
              {t('merchant.printer.modeEscpos')}
            </option>
          </NativeSelect>
        </Field>
        {settings.mode === 'escpos' ? (
          <>
            <Field label={t('merchant.printer.paper')}>
              <NativeSelect value={settings.width} onChange={(e) => savePrinterSettings({ width: Number(e.target.value) === 32 ? 32 : 48 })}>
                <option value={48}>80 mm</option>
                <option value={32}>58 mm</option>
              </NativeSelect>
            </Field>
            <Field label={t('merchant.printer.baud')} hint={t('merchant.printer.baudHint')}>
              <NativeSelect value={settings.baudRate} onChange={(e) => savePrinterSettings({ baudRate: Number(e.target.value) })}>
                {BAUD_RATES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </>
        ) : null}
      </div>

      {hydrated && !supported ? <Alert tone="info">{t('merchant.printer.unsupported')}</Alert> : null}

      {settings.mode === 'escpos' && supported ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={choose}>
            <Usb aria-hidden />
            {chosen ? t('merchant.printer.change') : t('merchant.printer.choose')}
          </Button>
          <Button onClick={test} loading={busy} disabled={!chosen}>
            <Printer aria-hidden />
            {t('merchant.printer.test')}
          </Button>
          <p className="text-caption text-ink-600" aria-live="polite">
            {!chosen
              ? t('merchant.printer.noPort')
              : settings.usbVendorId !== undefined
                ? t('merchant.printer.chosenPort', { id: `${hex(settings.usbVendorId)}:${hex(settings.usbProductId)}` })
                : t('merchant.printer.chosenSerial')}
          </p>
        </div>
      ) : null}
    </section>
  );
}
