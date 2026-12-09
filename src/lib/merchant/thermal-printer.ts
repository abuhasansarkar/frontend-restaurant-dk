'use client';

import { useSyncExternalStore } from 'react';
import type { PaperWidth } from './escpos';

/**
 * Printing straight to a thermal receipt printer over Web Serial (Chrome/Edge on desktop):
 * USB printers that show up as a COM port (USB-serial/CDC, or the vendor's "virtual port"
 * driver, e.g. Epson TM Virtual Port), serial and Bluetooth SPP printers. Settings live on this
 * device only: each counter PC chooses its own printer. Without it, the browser print dialog is used.
 */

export type PrinterSettings = {
  mode: 'browser' | 'escpos';
  baudRate: number;
  width: PaperWidth;
  /** The chosen port, to find it again among the granted ports. */
  usbVendorId?: number;
  usbProductId?: number;
  /** A port was picked (Bluetooth/serial ports carry no USB ids). */
  portChosen?: boolean;
};

export const BAUD_RATES = [9600, 19200, 38400, 57600, 115200] as const;
const KEY = 'rdk.printer.v1';
const DEFAULTS: PrinterSettings = { mode: 'browser', baudRate: 9600, width: 48 };

// Minimal Web Serial types (not in the TS DOM lib yet).
interface SerialPortInfo {
  usbVendorId?: number;
  usbProductId?: number;
}
interface SerialPortLike {
  getInfo(): SerialPortInfo;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  writable: WritableStream<Uint8Array> | null;
}
interface SerialLike {
  getPorts(): Promise<SerialPortLike[]>;
  requestPort(options?: object): Promise<SerialPortLike>;
}

const serial = (): SerialLike | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as unknown as { serial?: SerialLike }).serial);

export const serialSupported = () => !!serial();

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: PrinterSettings } = { raw: null, value: DEFAULTS };

function read(): PrinterSettings {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return DEFAULTS;
  }
  if (raw === cache.raw) return cache.value;
  let value = DEFAULTS;
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<PrinterSettings>) : {};
    value = {
      mode: parsed.mode === 'escpos' ? 'escpos' : 'browser',
      baudRate: BAUD_RATES.includes(parsed.baudRate as (typeof BAUD_RATES)[number]) ? parsed.baudRate! : DEFAULTS.baudRate,
      width: parsed.width === 32 ? 32 : 48,
      usbVendorId: typeof parsed.usbVendorId === 'number' ? parsed.usbVendorId : undefined,
      usbProductId: typeof parsed.usbProductId === 'number' ? parsed.usbProductId : undefined,
      portChosen: parsed.portChosen === true,
    };
  } catch {
    value = DEFAULTS;
  }
  cache = { raw, value };
  return value;
}

export function savePrinterSettings(next: Partial<PrinterSettings>) {
  const value = { ...read(), ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    return;
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePrinterSettings(): PrinterSettings {
  return useSyncExternalStore(subscribe, read, () => DEFAULTS);
}

export function getPrinterSettings(): PrinterSettings {
  return read();
}

/** Asks the user to pick the printer's port (needs a click). Remembers it on this device. */
export async function choosePrinterPort(): Promise<SerialPortInfo> {
  const s = serial();
  if (!s) throw new PrinterError('unsupported');
  const port = await s.requestPort();
  const info = port.getInfo();
  savePrinterSettings({ mode: 'escpos', usbVendorId: info.usbVendorId, usbProductId: info.usbProductId, portChosen: true });
  return info;
}

export class PrinterError extends Error {
  constructor(readonly code: 'unsupported' | 'no_port' | 'busy' | 'write_failed') {
    super(code);
    this.name = 'PrinterError';
  }
}

async function grantedPort(settings: PrinterSettings): Promise<SerialPortLike> {
  const s = serial();
  if (!s) throw new PrinterError('unsupported');
  const ports = await s.getPorts();
  const match =
    ports.find((p) => {
      const i = p.getInfo();
      return settings.usbVendorId !== undefined && i.usbVendorId === settings.usbVendorId && i.usbProductId === settings.usbProductId;
    }) ?? (ports.length === 1 ? ports[0] : undefined);
  if (!match) throw new PrinterError('no_port');
  return match;
}

/** One print at a time: a port can only be open once. */
let queue: Promise<unknown> = Promise.resolve();

/** Sends ESC/POS bytes to the remembered printer (opens, writes, closes). */
export function printBytes(bytes: Uint8Array, settings = read()): Promise<void> {
  const job = queue.then(async () => {
    const port = await grantedPort(settings);
    try {
      await port.open({ baudRate: settings.baudRate });
    } catch {
      throw new PrinterError('busy');
    }
    try {
      const writer = port.writable?.getWriter();
      if (!writer) throw new PrinterError('write_failed');
      try {
        await writer.write(bytes);
      } finally {
        writer.releaseLock();
      }
    } catch (err) {
      throw err instanceof PrinterError ? err : new PrinterError('write_failed');
    } finally {
      await port.close().catch(() => undefined);
    }
  });
  queue = job.catch(() => undefined);
  return job;
}
