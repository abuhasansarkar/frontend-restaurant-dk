'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Monitor, Pencil, Plug, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { formatDate, formatRelative } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { formatPairingCode, usePosDevices, useStaff, useStaffActions, type KitchenDevice } from '@/lib/merchant/staff';
import type { Schemas } from '@/lib/api/client';
import type { MessageKey } from '@/i18n/translate';
import { useLocale, useT } from '@/i18n/client';
import { ReceiptPrinter } from './receipt-printer';
import { SettingsTabs } from './settings-nav';

const ERRORS: Partial<Record<string, MessageKey>> = {
  POS_SERIAL_INVALID: 'merchant.devices.errors.POS_SERIAL_INVALID',
  POS_SERIAL_CLAIMED: 'merchant.devices.errors.POS_SERIAL_CLAIMED',
  TERMINAL_ID_TAKEN: 'merchant.devices.errors.TERMINAL_ID_TAKEN',
  POS_CREDENTIALS_INVALID: 'merchant.devices.errors.POS_CREDENTIALS_INVALID',
  POS_DEVICE_NOT_VERIFIED: 'merchant.devices.errors.POS_DEVICE_NOT_VERIFIED',
  POS_PROVIDER_UNSUPPORTED: 'merchant.devices.errors.POS_PROVIDER_UNSUPPORTED',
  FORBIDDEN: 'merchant.devices.errors.ownerOnly',
};

const card = 'flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';

type PosDevice = Schemas['PosDevice'];
type Pairing = { deviceId: string; name: string; code: string; expiresAt: string };

/** `/merchant/[rid]/settings/devices` (M14): kitchen screens, this device's receipt printer and POS terminals. */
export function DevicesPage() {
  const t = useT();
  const { can } = useMerchant();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('nav.settings')} />
      <SettingsTabs />
      <div className="flex max-w-4xl flex-col gap-6">
        <KitchenScreens />
        <ReceiptPrinter className={card} />
        {can('merchant.settings.write') ? <Terminals /> : null}
      </div>
    </div>
  );
}

function KitchenScreens() {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const staff = useStaff(rid, { poll: pairing !== null });
  const actions = useStaffActions(rid);
  const writable = can('staff.write');
  const [adding, setAdding] = useState(false);
  const [revoking, setRevoking] = useState<KitchenDevice | null>(null);
  const [renaming, setRenaming] = useState<KitchenDevice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function newCode(device: KitchenDevice) {
    setBusy(device.id);
    try {
      const r = await actions.pairingCode(device.id);
      setPairing({ deviceId: device.id, name: device.name, code: r.code, expiresAt: r.expiresAt });
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error) });
    } finally {
      setBusy(null);
    }
  }

  async function revoke() {
    if (!revoking) return;
    setBusy(revoking.id);
    try {
      await actions.revokeDevice(revoking.id);
      toast.success({ title: t('merchant.devices.revoked', { name: revoking.name }) });
      setRevoking(null);
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error) });
    } finally {
      setBusy(null);
    }
  }

  const devices = staff.data?.devices ?? [];
  const paired = pairing ? devices.find((d) => d.id === pairing.deviceId)?.paired : false;

  return (
    <section aria-labelledby="kitchen-screens" className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="kitchen-screens" className="text-h3 font-bold text-ink-900">
            {t('merchant.devices.kitchen')}
          </h2>
          <p className="text-body text-ink-600">{t('merchant.devices.kitchenNote')}</p>
        </div>
        {writable ? (
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            {t('merchant.devices.pair')}
          </Button>
        ) : null}
      </div>
      {staff.isPending ? (
        <Skeleton className="h-24 rounded-md" />
      ) : staff.isError ? (
        <ErrorState error={staff.error} onRetry={() => void staff.refetch()} />
      ) : devices.length === 0 ? (
        <p className="rounded-md bg-surface-sunken p-4 text-body text-ink-700">{t('merchant.devices.empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {devices.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
              <Monitor aria-hidden className="size-5 shrink-0 text-ink-600" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink-900">{d.name}</p>
                <p className="text-caption text-ink-600">
                  {d.paired
                    ? [
                        t('merchant.devices.pairedAt', { date: formatDate(d.pairedAt!, locale) }),
                        d.lastLoginAt ? t('merchant.devices.lastActive', { when: formatRelative(d.lastLoginAt, locale) }) : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : d.pairingPending
                      ? t('merchant.devices.waiting')
                      : t('merchant.devices.notPaired')}
                </p>
              </div>
              {writable ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setRenaming(d)} aria-label={t('merchant.devices.renameFor', { name: d.name })}>
                    <Pencil aria-hidden />
                    {t('merchant.devices.rename')}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busy === d.id && !revoking}
                    onClick={() => void newCode(d)}
                    aria-label={t('merchant.devices.newCodeFor', { name: d.name })}
                  >
                    {t('merchant.devices.newCode')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger-ink"
                    onClick={() => setRevoking(d)}
                    aria-label={t('merchant.devices.revokeFor', { name: d.name })}
                  >
                    {t('merchant.devices.revoke')}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        {adding ? (
          <AddScreen
            onCreated={(p) => {
              setAdding(false);
              setPairing(p);
            }}
          />
        ) : null}
      </Dialog>

      <Dialog open={pairing !== null} onOpenChange={(open) => !open && setPairing(null)}>
        {pairing ? (
          <PairingCode
            pairing={pairing}
            paired={!!paired}
            onRenew={async () => {
              const r = await actions.pairingCode(pairing.deviceId);
              setPairing({ ...pairing, code: r.code, expiresAt: r.expiresAt });
            }}
          />
        ) : null}
      </Dialog>

      <Dialog open={renaming !== null} onOpenChange={(open) => !open && setRenaming(null)}>
        {renaming ? <RenameScreen device={renaming} onDone={() => setRenaming(null)} rename={actions.renameDevice} /> : null}
      </Dialog>

      <Dialog open={revoking !== null} onOpenChange={(open) => !open && setRevoking(null)}>
        <DialogContent
          size="sm"
          title={t('merchant.devices.revokeTitle', { name: revoking?.name ?? '' })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy !== null} onClick={() => void revoke()}>
                {t('merchant.devices.revoke')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.devices.revokeBody')}</p>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function AddScreen({ onCreated }: { onCreated: (p: Pairing) => void }) {
  const t = useT();
  const { rid } = useMerchant();
  const actions = useStaffActions(rid);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!name.trim()) {
      setError(t('merchant.devices.errors.nameRequired'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onCreated(await actions.createDevice(name.trim()));
    } catch (e) {
      setError(merchantErrorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent
      size="sm"
      title={t('merchant.devices.pair')}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="outline">{t('common.cancel')}</Button>
          </DialogClose>
          <Button loading={busy} onClick={() => void create()}>
            {t('merchant.devices.createCode')}
          </Button>
        </>
      }
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <Field label={t('merchant.devices.name')} hint={t('merchant.devices.nameHint')} error={error ?? undefined}>
          <Input autoFocus maxLength={60} value={name} placeholder={t('merchant.devices.namePlaceholder')} onChange={(e) => setName(e.target.value)} />
        </Field>
      </form>
    </DialogContent>
  );
}

function useCountdown(until: string) {
  const [left, setLeft] = useState(() => Math.max(0, new Date(until).getTime() - Date.now()));
  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, new Date(until).getTime() - Date.now())), 1000);
    return () => clearInterval(id);
  }, [until]);
  return Math.ceil(left / 1000);
}

function PairingCode({ pairing, paired, onRenew }: { pairing: Pairing; paired: boolean; onRenew: () => Promise<void> }) {
  const t = useT();
  const seconds = useCountdown(pairing.expiresAt);
  const [busy, setBusy] = useState(false);
  const url = typeof window !== 'undefined' ? `${window.location.host}/device/pair` : '/device/pair';
  const code = formatPairingCode(pairing.code);
  const mmss = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <DialogContent
      size="sm"
      title={paired ? t('merchant.devices.pairedTitle', { name: pairing.name }) : t('merchant.devices.codeTitle', { name: pairing.name })}
      footer={
        <DialogClose asChild>
          <Button variant={paired ? 'primary' : 'outline'}>{t('common.close')}</Button>
        </DialogClose>
      }
    >
      {paired ? (
        <p role="status" className="flex items-center gap-2 text-body-lg font-semibold text-ink-900">
          <CheckCircle2 aria-hidden className="size-6 text-success" />
          {t('merchant.devices.pairedBody', { name: pairing.name })}
        </p>
      ) : (
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="text-body text-ink-800">{t('merchant.devices.pairHelp', { url })}</p>
          <p className="tnum rounded-lg bg-surface-sunken px-6 py-4 font-mono text-[2.5rem] font-bold tracking-widest text-ink-900">
            {/* Screen readers get the code one character at a time. */}
            <span className="sr-only">{pairing.code.split('').join(' ')}</span>
            <span aria-hidden>{code}</span>
          </p>
          {seconds > 0 ? (
            <p className="text-caption text-ink-600" aria-live={seconds <= 60 ? 'polite' : 'off'}>
              {seconds <= 60 ? t('merchant.devices.expiresSoon') : t('merchant.devices.expiresIn', { time: mmss })}
            </p>
          ) : (
            <div className="flex flex-col items-center gap-2" role="status">
              <p className="text-body font-semibold text-warning-ink">{t('merchant.devices.codeExpired')}</p>
              <Button
                variant="outline"
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onRenew();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t('merchant.devices.newCode')}
              </Button>
            </div>
          )}
          <p className="text-caption text-ink-600">{t('merchant.devices.waiting')}</p>
        </div>
      )}
    </DialogContent>
  );
}

function Terminals() {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const pos = usePosDevices(true);
  const actions = useStaffActions(rid);
  const [form, setForm] = useState({ serialNo: '', invoiceNo: '' });
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const verified = pos.data?.filter((d) => d.status === 'verified') ?? [];
  const [connecting, setConnecting] = useState<PosDevice | null>(null);

  async function claim() {
    if (form.serialNo.trim().length < 4 || !form.invoiceNo.trim()) {
      setError(t('merchant.devices.errors.claimFields'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await actions.claimPos({ serialNo: form.serialNo.trim(), invoiceNo: form.invoiceNo.trim() });
      toast.success({ title: t('merchant.devices.claimed') });
      setForm({ serialNo: '', invoiceNo: '' });
      setOpen(false);
    } catch (e) {
      setError(merchantErrorMessage(t, e, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="pos-terminals" className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="pos-terminals" className="text-h3 font-bold text-ink-900">
            {t('merchant.devices.terminals')}
          </h2>
          <p className="text-body text-ink-600">{t('merchant.devices.terminalsNote')}</p>
        </div>
        <Button variant="outline" onClick={() => setOpen(true)}>
          <Plus aria-hidden className="size-4" />
          {t('merchant.devices.addTerminal')}
        </Button>
      </div>
      {pos.isPending ? (
        <Skeleton className="h-16 rounded-md" />
      ) : pos.isError ? (
        <ErrorState error={pos.error} onRetry={() => void pos.refetch()} />
      ) : pos.data.length === 0 ? (
        <p className="rounded-md bg-surface-sunken p-4 text-body text-ink-700">{t('merchant.devices.noTerminals')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {pos.data.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
              <CreditCard aria-hidden className="size-5 shrink-0 text-ink-600" />
              <div className="min-w-0 flex-1">
                <p className="tnum font-semibold text-ink-900">{d.serialNo}</p>
                <p className="text-caption text-ink-600">
                  {d.status === 'verified' && d.verifiedAt
                    ? t('merchant.devices.verifiedAt', { date: formatDate(d.verifiedAt, locale) })
                    : d.status === 'pending'
                      ? t('merchant.devices.checking')
                      : t('merchant.devices.addedAt', { date: formatDate(d.createdAt, locale) })}
                </p>
              </div>
              {d.connected ? <span className="tnum text-caption text-ink-700">{t('merchant.devices.connectedAs', { id: d.terminalId ?? '' })}</span> : null}
              <StatusChip domain="posDevice" value={d.status} size="sm" />
              {d.status === 'verified' ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setConnecting(d)}
                  aria-label={t(d.connected ? 'merchant.devices.reconnectFor' : 'merchant.devices.connectFor', { serial: d.serialNo })}
                >
                  <Plug aria-hidden />
                  {d.connected ? t('merchant.devices.reconnect') : t('merchant.devices.connect')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {pos.data && pos.data.length > 0 && verified.length === 0 ? (
        <p className="text-caption font-semibold text-warning-ink">{t('merchant.devices.noVerified')}</p>
      ) : null}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          size="sm"
          title={t('merchant.devices.addTerminal')}
          description={t('merchant.devices.addTerminalNote')}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button loading={busy} onClick={() => void claim()}>
                {t('merchant.devices.addTerminal')}
              </Button>
            </>
          }
        >
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void claim();
            }}
          >
            <FormError message={error} />
            <Field label={t('merchant.devices.serial')} required>
              <Input value={form.serialNo} maxLength={60} onChange={(e) => setForm((f) => ({ ...f, serialNo: e.target.value }))} />
            </Field>
            <Field label={t('merchant.devices.invoice')} hint={t('merchant.devices.invoiceHint')} required>
              <Input value={form.invoiceNo} maxLength={60} onChange={(e) => setForm((f) => ({ ...f, invoiceNo: e.target.value }))} />
            </Field>
            <button type="submit" hidden />
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={connecting !== null} onOpenChange={(o) => !o && setConnecting(null)}>
        {connecting ? <ConnectTerminal device={connecting} onDone={() => setConnecting(null)} connect={actions.connectPos} /> : null}
      </Dialog>
    </section>
  );
}

function RenameScreen({ device, rename, onDone }: { device: KitchenDevice; rename: (id: string, name: string) => Promise<void>; onDone: () => void }) {
  const t = useT();
  const [name, setName] = useState(device.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const next = name.trim();
    if (!next) return setError(t('merchant.devices.nameRequired'));
    if (next === device.name) return onDone();
    setBusy(true);
    setError(null);
    try {
      await rename(device.id, next);
      toast.success({ title: t('merchant.devices.renamed', { name: next }) });
      onDone();
    } catch (e) {
      setError(merchantErrorMessage(t, e));
      setBusy(false);
    }
  }

  return (
    <DialogContent
      size="sm"
      title={t('merchant.devices.renameTitle')}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="outline">{t('common.cancel')}</Button>
          </DialogClose>
          <Button loading={busy} onClick={() => void save()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <FormError message={error} />
        <Field label={t('merchant.devices.name')} hint={t('merchant.devices.nameHint')} required>
          <Input value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} />
        </Field>
        <button type="submit" hidden />
      </form>
    </DialogContent>
  );
}

function ConnectTerminal({
  device,
  connect,
  onDone,
}: {
  device: PosDevice;
  connect: (id: string, body: { terminalId: string; credentials?: Record<string, string> }) => Promise<void>;
  onDone: () => void;
}) {
  const t = useT();
  const [terminalId, setTerminalId] = useState(device.terminalId ?? '');
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!terminalId.trim()) return setError(t('merchant.devices.terminalIdRequired'));
    setBusy(true);
    setError(null);
    try {
      await connect(device.id, { terminalId: terminalId.trim(), ...(apiKey.trim() ? { credentials: { apiKey: apiKey.trim() } } : {}) });
      toast.success({ title: t('merchant.devices.connected', { serial: device.serialNo }) });
      onDone();
    } catch (e) {
      setError(merchantErrorMessage(t, e, ERRORS));
      setBusy(false);
    }
  }

  return (
    <DialogContent
      size="sm"
      title={t('merchant.devices.connectTitle', { serial: device.serialNo })}
      description={t('merchant.devices.connectNote')}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="outline">{t('common.cancel')}</Button>
          </DialogClose>
          <Button loading={busy} onClick={() => void save()}>
            {t('merchant.devices.connect')}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <FormError message={error} />
        <Field label={t('merchant.devices.terminalId')} hint={t('merchant.devices.terminalIdHint')} required>
          <Input value={terminalId} maxLength={80} autoComplete="off" onChange={(e) => setTerminalId(e.target.value)} />
        </Field>
        <Field label={t('merchant.devices.apiKey')} hint={t('merchant.devices.apiKeyHint')} optionalText={t('common.optional')}>
          <Input type="password" value={apiKey} maxLength={200} autoComplete="off" onChange={(e) => setApiKey(e.target.value)} />
        </Field>
        <button type="submit" hidden />
      </form>
    </DialogContent>
  );
}
