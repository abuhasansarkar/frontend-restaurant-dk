'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Home, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { isApiError } from '@/lib/api/errors';
import { useAddressMutations, useSavedAddresses, type SavedAddress } from '@/lib/customer/account';
import { customerErrorMessage } from '@/lib/customer/errors';
import { locationActions, type SelectedAddress } from '@/lib/customer/location';
import { useHref, useT } from '@/i18n/client';
import { AddressSearch } from './address-search';

function fullText(a: SavedAddress) {
  const unit = [a.floor ? `${a.floor}.` : null, a.door].filter(Boolean).join(' ');
  return `${a.street} ${a.houseNo}${unit ? `, ${unit}` : ''}, ${a.postcode} ${a.city}`;
}

/** C15 — saved addresses: add, edit, make default, delete, and "order here". */
export function AddressesView() {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const addresses = useSavedAddresses();
  const { update, remove } = useAddressMutations();
  const [editing, setEditing] = useState<SavedAddress | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SavedAddress | null>(null);
  const items = addresses.data ?? [];
  const fail = (err: unknown) => toast.error({ title: customerErrorMessage(t, err) });

  function use(a: SavedAddress) {
    locationActions.setAddress({
      providerId: a.providerId,
      text: a.text,
      postcode: a.postcode,
      city: a.city,
      lat: a.location.lat,
      lng: a.location.lng,
    });
    router.push(href('/restaurants'));
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h1 font-bold text-ink-900">{t('customer.addresses.title')}</h1>
        <Button onClick={() => setEditing('new')}>
          <Plus aria-hidden />
          {t('customer.addresses.add')}
        </Button>
      </div>
      {addresses.isPending ? (
        <Skeleton className="h-32 rounded-lg" />
      ) : addresses.isError ? (
        <ErrorState error={addresses.error} onRetry={() => addresses.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={<MapPin />} title={t('customer.addresses.emptyTitle')} body={t('customer.addresses.emptyBody')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start gap-4 rounded-lg border border-border-subtle bg-surface p-4 shadow-e1">
              <Home aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-700" />
              <div className="min-w-48 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-ink-900">
                  {a.label || a.street}
                  {a.isDefault ? (
                    <Badge tone="transit" size="sm">
                      {t('customer.addresses.default')}
                    </Badge>
                  ) : null}
                </p>
                <p className="text-body text-ink-800">{fullText(a)}</p>
                {a.instructions ? <p className="text-caption text-ink-600">“{a.instructions}”</p> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => use(a)}>
                  {t('customer.addresses.use')}
                </Button>
                {!a.isDefault ? (
                  <Button size="sm" variant="ghost" disabled={update.isPending} onClick={() => update.mutate({ id: a.id, isDefault: true }, { onError: fail })}>
                    {t('customer.addresses.makeDefault')}
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => setEditing(a)}>
                  <Pencil aria-hidden />
                  {t('customer.addresses.edit')}
                </Button>
                <Button size="sm" variant="ghost" className="text-danger-ink" onClick={() => setDeleting(a)}>
                  <Trash2 aria-hidden />
                  {t('customer.addresses.delete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        {editing !== null ? (
          <AddressForm key={editing === 'new' ? 'new' : editing.id} address={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
        ) : null}
      </Sheet>

      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent
          size="sm"
          title={t('customer.addresses.deleteTitle')}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button
                variant="danger"
                loading={remove.isPending}
                onClick={() =>
                  deleting &&
                  remove.mutate(deleting.id, {
                    onSuccess: () => {
                      toast.success({ title: t('customer.addresses.deleted') });
                      setDeleting(null);
                    },
                    onError: fail,
                  })
                }
              >
                {t('customer.addresses.delete')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{deleting ? t('customer.addresses.deleteBody', { address: fullText(deleting) }) : null}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AddressForm({ address, onDone }: { address: SavedAddress | null; onDone: () => void }) {
  const t = useT();
  const { create, update } = useAddressMutations();
  const [picked, setPicked] = useState<SelectedAddress | null>(null);
  const [label, setLabel] = useState(address?.label ?? '');
  const [floor, setFloor] = useState(address?.floor ?? '');
  const [door, setDoor] = useState(address?.door ?? '');
  const [instructions, setInstructions] = useState(address?.instructions ?? '');
  const [error, setError] = useState<string | null>(null);
  const busy = create.isPending || update.isPending;
  const clean = (v: string) => v.trim() || null;

  async function save() {
    setError(null);
    const fields = { label: clean(label), floor: clean(floor), door: clean(door), instructions: clean(instructions) };
    try {
      if (address) {
        await update.mutateAsync({ id: address.id, ...fields });
      } else {
        if (!picked) return setError(t('customer.addresses.chooseFirst'));
        await create.mutateAsync({ providerId: picked.providerId, ...fields });
      }
      toast.success({ title: t('customer.addresses.saved') });
      onDone();
    } catch (err) {
      const code = isApiError(err) ? err.code : '';
      setError(code === 'LIMIT_REACHED' || code === 'ADDRESS_NOT_FOUND' ? t(`customer.addresses.${code}`) : customerErrorMessage(t, err));
    }
  }

  return (
    <SheetContent
      title={address ? t('customer.addresses.editTitle') : t('customer.addresses.newTitle')}
      footer={
        <Button block size="lg" loading={busy} onClick={save}>
          {t('customer.addresses.save')}
        </Button>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <FormError message={error} />
        {address ? (
          <p className="flex items-start gap-2 rounded-md bg-surface-sunken p-3 text-body text-ink-900">
            <MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-700" />
            {address.text}
          </p>
        ) : picked ? (
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-surface-sunken p-3 text-body text-ink-900">
            <MapPin aria-hidden className="size-5 text-brand-700" />
            <span className="flex-1">{t('customer.addresses.chosen', { address: picked.text })}</span>
            <Button size="sm" variant="link" onClick={() => setPicked(null)}>
              {t('customer.address.change')}
            </Button>
          </div>
        ) : (
          <AddressSearch onSelect={setPicked} autoFocus />
        )}
        <Field label={t('customer.addresses.label')}>
          <Input value={label} maxLength={40} placeholder={t('customer.addresses.labelPlaceholder')} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('customer.address.floor')}>
            <Input value={floor} maxLength={10} onChange={(e) => setFloor(e.target.value)} />
          </Field>
          <Field label={t('customer.address.door')}>
            <Input value={door} maxLength={10} onChange={(e) => setDoor(e.target.value)} />
          </Field>
        </div>
        <Field label={t('customer.addresses.instructions')}>
          <Textarea
            rows={2}
            maxLength={200}
            value={instructions}
            placeholder={t('customer.addresses.instructionsPlaceholder')}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </Field>
      </form>
    </SheetContent>
  );
}
