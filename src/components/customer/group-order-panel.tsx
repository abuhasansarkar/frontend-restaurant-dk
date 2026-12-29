'use client';

import { useState } from 'react';
import { Copy, Lock, LockOpen, Share2, Users, X } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { useSession } from '@/lib/auth/session';
import { useCart } from '@/lib/customer/cart';
import { customerErrorMessage } from '@/lib/customer/errors';
import {
  GROUP_NAME_MAX,
  groupOf,
  groupPath,
  useEndGroup,
  useRemoveParticipant,
  useSetGroupStatus,
  useStartGroup,
  type HostGroup,
} from '@/lib/customer/group-order';
import { useHref, useT } from '@/i18n/client';

/** F39 host: starts a group order for this restaurant, or opens the running one. */
export function GroupOrderButton({ restaurantId, name, size }: { restaurantId: string; name: string; size?: 'sm' | 'md' }) {
  const t = useT();
  const group = groupOf(useCart().data, restaurantId);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={group ? 'secondary' : 'outline'} size={size} onClick={() => setOpen(true)}>
        <Users aria-hidden />
        {group ? t('customer.group.running', { count: group.participants.length + 1 }) : t('customer.group.start')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open ? group ? <Running group={group} name={name} onDone={() => setOpen(false)} /> : <Start restaurantId={restaurantId} name={name} /> : null}
      </Dialog>
    </>
  );
}

function Start({ restaurantId, name }: { restaurantId: string; name: string }) {
  const t = useT();
  const session = useSession();
  const start = useStartGroup();
  const [hostName, setHostName] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const value = hostName ?? session.data?.user.firstName ?? '';
  return (
    <DialogContent
      title={t('customer.group.startTitle', { name })}
      description={t('customer.group.startBody')}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="outline">{t('common.cancel')}</Button>
          </DialogClose>
          <Button type="submit" form="group-start" loading={start.isPending}>
            {t('customer.group.create')}
          </Button>
        </>
      }
    >
      <form
        id="group-start"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (value.trim()) start.mutate({ restaurantId, hostName: value.trim() });
        }}
      >
        <FormError message={start.isError ? customerErrorMessage(t, start.error) : null} />
        <Field
          label={t('customer.group.yourName')}
          hint={t('customer.group.yourNameHint')}
          required
          error={tried && !value.trim() ? t('auth.errors.required') : undefined}
        >
          <Input value={value} maxLength={GROUP_NAME_MAX} autoComplete="given-name" onChange={(e) => setHostName(e.target.value)} />
        </Field>
      </form>
    </DialogContent>
  );
}

function Running({ group, name, onDone }: { group: HostGroup; name: string; onDone: () => void }) {
  const t = useT();
  const href = useHref();
  const status = useSetGroupStatus();
  const end = useEndGroup();
  const remove = useRemoveParticipant();
  const [ending, setEnding] = useState(false);
  const url = `${window.location.origin}${href(groupPath(group.token))}`;
  const open = group.status === 'open';
  const fail = (error: unknown) => toast.error({ title: customerErrorMessage(t, error) });

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success({ title: t('customer.group.copied') });
    } catch {
      // No clipboard access: the link stands in the field, ready to select.
    }
  }

  return (
    <DialogContent title={t('customer.group.runningTitle', { name })} description={t('customer.group.runningBody')}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-caption font-semibold text-ink-900">{t('customer.group.link')}</span>
            <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button onClick={copy}>
              <Copy aria-hidden />
              {t('customer.group.copy')}
            </Button>
            {typeof navigator.share === 'function' ? (
              <Button variant="outline" onClick={() => void navigator.share({ title: t('customer.group.shareTitle', { name }), url }).catch(() => undefined)}>
                <Share2 aria-hidden />
                {t('customer.group.share')}
              </Button>
            ) : null}
          </div>
        </div>

        <section aria-labelledby="group-people">
          <h3 id="group-people" className="text-body font-semibold text-ink-900">
            {t('customer.group.people', { count: group.participants.length + 1 })}
          </h3>
          <ul className="mt-1 divide-y divide-border-subtle">
            <li className="flex min-h-11 items-center text-body text-ink-900">
              {group.hostName} <span className="ml-2 text-caption text-ink-600">({t('customer.group.you')})</span>
            </li>
            {group.participants.map((p) => (
              <li key={p.id} className="flex min-h-11 items-center justify-between gap-3 text-body text-ink-900">
                <span className="min-w-0 truncate">{p.name}</span>
                <IconButton
                  label={t('customer.group.remove', { name: p.name })}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate({ restaurantId: group.restaurantId, participantId: p.id }, { onError: fail })}
                >
                  <X />
                </IconButton>
              </li>
            ))}
          </ul>
        </section>

        <div className="flex flex-col gap-2 border-t border-border-subtle pt-4">
          <p className="text-caption text-ink-700">{open ? t('customer.group.openHint') : t('customer.group.lockedHint')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              loading={status.isPending}
              onClick={() => status.mutate({ restaurantId: group.restaurantId, status: open ? 'locked' : 'open' }, { onError: fail })}
            >
              {open ? <Lock aria-hidden /> : <LockOpen aria-hidden />}
              {open ? t('customer.group.lock') : t('customer.group.unlock')}
            </Button>
            {ending ? (
              <Button
                variant="danger"
                loading={end.isPending}
                onClick={() =>
                  end.mutate(group.restaurantId, {
                    onSuccess: () => {
                      toast.success({ title: t('customer.group.ended') });
                      onDone();
                    },
                    onError: fail,
                  })
                }
              >
                {t('customer.group.endConfirm')}
              </Button>
            ) : (
              <Button variant="ghost" className="text-danger-ink" onClick={() => setEnding(true)}>
                {t('customer.group.end')}
              </Button>
            )}
          </div>
          {ending ? <p className="text-caption text-danger-ink">{t('customer.group.endBody')}</p> : null}
        </div>
      </div>
    </DialogContent>
  );
}
