'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { adminErrorMessage, adminKeys, useBanners, useCuisines, useServiceAreas, type Banner, type Cuisine, type ServiceArea } from '@/lib/admin/admin';
import { formatDate } from '@/lib/format';
import { useLocale, useT } from '@/i18n/client';
import { DataTable, ListState, Need, Section, td } from './common';

/** A small create/edit dialog: fields as children, `onSave` throws on failure. */
function EditDialog({
  open,
  onOpenChange,
  title,
  onSave,
  children,
  errors,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  onSave: () => Promise<void>;
  children: React.ReactNode;
  errors?: Parameters<typeof adminErrorMessage>[2];
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await onSave();
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error && !isApiError(e) ? e.message : adminErrorMessage(t, e, errors));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => (setError(null), onOpenChange(o))}>
      <DialogContent
        title={title}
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
        <div className="flex flex-col gap-4">
          {children}
          <FormError message={error} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---- AD10 cuisines & banners --------------------------------------------------------------------

/** `/admin/catalog` (AD10, super): cuisine tags and home-page banners. */
export function CatalogPage() {
  const t = useT();
  return (
    <Need perm="admin.settings.write">
      <div className="flex max-w-5xl flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.catalog')} />
        <Cuisines />
        <Banners />
      </div>
    </Need>
  );
}

function Cuisines() {
  const t = useT();
  const queryClient = useQueryClient();
  const list = useCuisines();
  const [edit, setEdit] = useState<Cuisine | 'new' | null>(null);
  const [form, setForm] = useState({ code: '', nameDa: '', nameEn: '', sort: '0' });
  const rows = list.data ?? [];
  const refresh = () => void queryClient.invalidateQueries({ queryKey: adminKeys.cuisines });

  function open(c: Cuisine | 'new') {
    setForm(
      c === 'new'
        ? { code: '', nameDa: '', nameEn: '', sort: String((rows.at(-1)?.sort ?? 0) + 10) }
        : { code: c.code, nameDa: c.nameDa, nameEn: c.nameEn, sort: String(c.sort) },
    );
    setEdit(c);
  }

  async function save() {
    const body = { nameDa: form.nameDa.trim(), nameEn: form.nameEn.trim(), sort: Number(form.sort) || 0 };
    if (!body.nameDa || !body.nameEn) throw new Error(t('admin.catalog.namesRequired'));
    if (edit === 'new') {
      if (!/^[a-z0-9_-]{1,40}$/.test(form.code)) throw new Error(t('admin.catalog.codeInvalid'));
      await api.POST('/api/v1/admin/cuisines', { body: { code: form.code, ...body } });
    } else if (edit) {
      await api.PATCH('/api/v1/admin/cuisines/{code}', { params: { path: { code: edit.code } }, body });
    }
    toast.success({ title: t('admin.catalog.saved') });
    refresh();
  }

  async function remove(c: Cuisine) {
    if (!window.confirm(t('admin.catalog.deleteCuisine', { name: c.nameDa }))) return;
    try {
      await api.DELETE('/api/v1/admin/cuisines/{code}', { params: { path: { code: c.code } } });
      toast.success({ title: t('admin.catalog.deleted') });
      refresh();
    } catch (e) {
      toast.error({ title: adminErrorMessage(t, e, { CUISINE_IN_USE: 'admin.catalog.inUse' }) });
    }
  }

  return (
    <Section
      title={t('admin.catalog.cuisines')}
      actions={
        <Button size="sm" variant="outline" onClick={() => open('new')}>
          <Plus aria-hidden />
          {t('admin.catalog.addCuisine')}
        </Button>
      }
    >
      <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.catalog.noCuisines')}>
        <DataTable
          caption={t('admin.catalog.cuisines')}
          columns={[
            t('admin.catalog.code'),
            t('admin.catalog.nameDa'),
            t('admin.catalog.nameEn'),
            t('admin.catalog.sort'),
            t('admin.merchants.restaurants'),
            '',
          ]}
          numeric={[3, 4]}
        >
          {rows.map((c) => (
            <tr key={c.code}>
              <th scope="row" className={`${td} font-mono text-caption`}>
                {c.code}
              </th>
              <td className={td}>{c.nameDa}</td>
              <td className={td}>{c.nameEn}</td>
              <td className={`${td} tnum text-right`}>{c.sort}</td>
              <td className={`${td} tnum text-right`}>{c.restaurants ?? 0}</td>
              <td className={`${td} text-right whitespace-nowrap`}>
                <IconButton label={t('common.edit')} variant="ghost" size="sm" onClick={() => open(c)}>
                  <Pencil />
                </IconButton>
                <IconButton label={t('admin.catalog.delete')} variant="ghost" size="sm" disabled={!!c.restaurants} onClick={() => void remove(c)}>
                  <Trash2 />
                </IconButton>
              </td>
            </tr>
          ))}
        </DataTable>
      </ListState>
      <EditDialog
        open={edit !== null}
        onOpenChange={(o) => !o && setEdit(null)}
        title={edit === 'new' ? t('admin.catalog.addCuisine') : t('admin.catalog.editCuisine')}
        onSave={save}
        errors={{ CUISINE_EXISTS: 'admin.catalog.exists' }}
      >
        <Field label={t('admin.catalog.code')} hint={t('admin.catalog.codeHint')} required>
          <Input value={form.code} disabled={edit !== 'new'} maxLength={40} onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase() })} />
        </Field>
        <Field label={t('admin.catalog.nameDa')} required>
          <Input value={form.nameDa} maxLength={60} onChange={(e) => setForm({ ...form, nameDa: e.target.value })} />
        </Field>
        <Field label={t('admin.catalog.nameEn')} required>
          <Input value={form.nameEn} maxLength={60} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} />
        </Field>
        <Field label={t('admin.catalog.sort')}>
          <Input type="number" min={0} max={10000} value={form.sort} onChange={(e) => setForm({ ...form, sort: e.target.value })} />
        </Field>
      </EditDialog>
    </Section>
  );
}

const toLocalInput = (iso: string | null) =>
  iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '';
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

function Banners() {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const list = useBanners();
  const rows = list.data ?? [];
  const [edit, setEdit] = useState<Banner | 'new' | null>(null);
  const empty = {
    titleDa: '',
    titleEn: '',
    imageUrl: '',
    linkUrl: '',
    startsAt: toLocalInput(new Date().toISOString()),
    endsAt: '',
    cities: '',
    active: true,
    sort: '0',
  };
  const [form, setForm] = useState(empty);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: adminKeys.banners });

  function open(b: Banner | 'new') {
    setForm(
      b === 'new'
        ? empty
        : {
            titleDa: b.titleDa,
            titleEn: b.titleEn ?? '',
            imageUrl: b.imageUrl,
            linkUrl: b.linkUrl ?? '',
            startsAt: toLocalInput(b.startsAt),
            endsAt: toLocalInput(b.endsAt),
            cities: b.cities.join(', '),
            active: b.active,
            sort: String(b.sort),
          },
    );
    setEdit(b);
  }

  async function save() {
    if (!form.titleDa.trim()) throw new Error(t('admin.catalog.titleRequired'));
    if (!form.imageUrl.startsWith('https://')) throw new Error(t('admin.catalog.httpsOnly'));
    const startsAt = fromLocalInput(form.startsAt);
    if (!startsAt) throw new Error(t('admin.catalog.startRequired'));
    const body = {
      titleDa: form.titleDa.trim(),
      titleEn: form.titleEn.trim() || null,
      imageUrl: form.imageUrl.trim(),
      linkUrl: form.linkUrl.trim() || null,
      startsAt,
      endsAt: fromLocalInput(form.endsAt),
      cities: form.cities
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      active: form.active,
      sort: Number(form.sort) || 0,
    };
    if (edit === 'new') await api.POST('/api/v1/admin/banners', { body });
    else if (edit) await api.PATCH('/api/v1/admin/banners/{id}', { params: { path: { id: edit.id } }, body });
    toast.success({ title: t('admin.catalog.saved') });
    refresh();
  }

  async function remove(b: Banner) {
    if (!window.confirm(t('admin.catalog.deleteBanner', { name: b.titleDa }))) return;
    try {
      await api.DELETE('/api/v1/admin/banners/{id}', { params: { path: { id: b.id } } });
      toast.success({ title: t('admin.catalog.deleted') });
      refresh();
    } catch (e) {
      toast.error({ title: adminErrorMessage(t, e) });
    }
  }

  return (
    <Section
      title={t('admin.catalog.banners')}
      actions={
        <Button size="sm" variant="outline" onClick={() => open('new')}>
          <Plus aria-hidden />
          {t('admin.catalog.addBanner')}
        </Button>
      }
    >
      <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.catalog.noBanners')}>
        <ul className="grid gap-4 md:grid-cols-2">
          {rows.map((b) => (
            <li key={b.id} className="flex flex-col overflow-hidden rounded-lg border border-border-subtle">
              {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of an external https image */}
              <img src={b.imageUrl} alt="" className="aspect-[3/1] w-full bg-surface-sunken object-cover" />
              <div className="flex flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-ink-900">{b.titleDa}</p>
                  <Badge tone={b.active ? 'success' : 'neutral'}>{b.active ? t('admin.catalog.active') : t('admin.catalog.inactive')}</Badge>
                </div>
                <p className="tnum text-caption text-ink-600">
                  {formatDate(b.startsAt, locale)} – {b.endsAt ? formatDate(b.endsAt, locale) : t('admin.catalog.noEnd')}
                  {' · '}
                  {b.cities.length ? b.cities.join(', ') : t('admin.catalog.allCities')}
                </p>
                <div className="flex justify-end gap-1">
                  <IconButton label={t('common.edit')} variant="ghost" size="sm" onClick={() => open(b)}>
                    <Pencil />
                  </IconButton>
                  <IconButton label={t('admin.catalog.delete')} variant="ghost" size="sm" onClick={() => void remove(b)}>
                    <Trash2 />
                  </IconButton>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </ListState>
      <EditDialog
        open={edit !== null}
        onOpenChange={(o) => !o && setEdit(null)}
        title={edit === 'new' ? t('admin.catalog.addBanner') : t('admin.catalog.editBanner')}
        onSave={save}
      >
        <Field label={t('admin.catalog.titleDa')} required>
          <Input value={form.titleDa} maxLength={120} onChange={(e) => setForm({ ...form, titleDa: e.target.value })} />
        </Field>
        <Field label={t('admin.catalog.titleEn')} optionalText={t('common.optional')}>
          <Input value={form.titleEn} maxLength={120} onChange={(e) => setForm({ ...form, titleEn: e.target.value })} />
        </Field>
        <Field label={t('admin.catalog.imageUrl')} hint={t('admin.catalog.imageHint')} required>
          <Input type="url" value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://" />
        </Field>
        <Field label={t('admin.catalog.linkUrl')} hint={t('admin.catalog.linkHint')} optionalText={t('common.optional')}>
          <Input value={form.linkUrl} onChange={(e) => setForm({ ...form, linkUrl: e.target.value })} placeholder="/restauranter/pizza" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('admin.catalog.startsAt')} required>
            <Input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
          </Field>
          <Field label={t('admin.catalog.endsAt')} optionalText={t('common.optional')}>
            <Input type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
          </Field>
        </div>
        <Field label={t('admin.catalog.cities')} hint={t('admin.catalog.citiesHint')} optionalText={t('common.optional')}>
          <Input value={form.cities} onChange={(e) => setForm({ ...form, cities: e.target.value })} />
        </Field>
        <Field label={t('admin.catalog.sort')}>
          <Input type="number" min={0} max={10000} value={form.sort} onChange={(e) => setForm({ ...form, sort: e.target.value })} />
        </Field>
        <Switch label={t('admin.catalog.active')} checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
      </EditDialog>
    </Section>
  );
}

// ---- AD11 service areas ---------------------------------------------------------------------------

/** `/admin/service-areas` (AD11, super): where we operate, as lists of postcodes. */
export function ServiceAreasPage() {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const list = useServiceAreas();
  const rows = list.data ?? [];
  const [edit, setEdit] = useState<ServiceArea | 'new' | null>(null);
  const [form, setForm] = useState({ name: '', postcodes: '', active: true });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: adminKeys.serviceAreas });

  function open(a: ServiceArea | 'new') {
    setForm(a === 'new' ? { name: '', postcodes: '', active: true } : { name: a.name, postcodes: a.postcodes.join(', '), active: a.active });
    setEdit(a);
  }

  async function save() {
    const postcodes = [...new Set(form.postcodes.split(/[\s,;]+/).filter(Boolean))];
    const bad = postcodes.filter((p) => !/^\d{4}$/.test(p));
    if (form.name.trim().length < 2) throw new Error(t('admin.areas.nameShort'));
    if (postcodes.length === 0) throw new Error(t('admin.areas.noPostcodes'));
    if (bad.length) throw new Error(t('admin.areas.badPostcodes', { list: bad.slice(0, 5).join(', ') }));
    try {
      const body = { name: form.name.trim(), postcodes, active: form.active };
      if (edit === 'new') await api.POST('/api/v1/admin/service-areas', { body });
      else if (edit) await api.PATCH('/api/v1/admin/service-areas/{id}', { params: { path: { id: edit.id } }, body });
    } catch (e) {
      if (isApiError(e) && e.code === 'POSTCODE_IN_OTHER_AREA') {
        const taken = ((e.problem as { postcodes?: { postcode: string; area: string }[] }).postcodes ?? []).slice(0, 5);
        throw new Error(t('admin.areas.taken', { list: taken.map((p) => `${p.postcode} (${p.area})`).join(', ') }));
      }
      throw e;
    }
    toast.success({ title: t('admin.catalog.saved') });
    refresh();
  }

  async function remove(a: ServiceArea) {
    if (!window.confirm(t('admin.areas.delete', { name: a.name }))) return;
    try {
      await api.DELETE('/api/v1/admin/service-areas/{id}', { params: { path: { id: a.id } } });
      toast.success({ title: t('admin.catalog.deleted') });
      refresh();
    } catch (e) {
      toast.error({ title: adminErrorMessage(t, e) });
    }
  }

  return (
    <Need perm="admin.settings.write">
      <div className="flex max-w-5xl flex-col gap-6">
        <PageHeader
          className="mb-0"
          title={t('nav.admin.serviceAreas')}
          description={t('admin.areas.intro')}
          actions={
            <Button onClick={() => open('new')}>
              <Plus aria-hidden />
              {t('admin.areas.add')}
            </Button>
          }
        />
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.areas.empty')}>
          <DataTable
            caption={t('nav.admin.serviceAreas')}
            columns={[t('admin.col.name'), t('admin.areas.postcodes'), t('admin.col.updated'), t('admin.col.status'), '']}
          >
            {rows.map((a) => (
              <tr key={a.id}>
                <th scope="row" className={`${td} font-semibold`}>
                  {a.name}
                </th>
                <td className={`${td} tnum`}>
                  <span className="line-clamp-2 max-w-md">{a.postcodes.join(', ')}</span>
                  <span className="text-caption text-ink-600">{t('admin.areas.count', { n: a.postcodes.length })}</span>
                </td>
                <td className={`${td} tnum`}>{formatDate(a.updatedAt, locale)}</td>
                <td className={td}>
                  <Badge tone={a.active ? 'success' : 'neutral'}>{a.active ? t('admin.catalog.active') : t('admin.catalog.inactive')}</Badge>
                </td>
                <td className={`${td} text-right whitespace-nowrap`}>
                  <IconButton label={t('common.edit')} variant="ghost" size="sm" onClick={() => open(a)}>
                    <Pencil />
                  </IconButton>
                  <IconButton label={t('admin.catalog.delete')} variant="ghost" size="sm" onClick={() => void remove(a)}>
                    <Trash2 />
                  </IconButton>
                </td>
              </tr>
            ))}
          </DataTable>
        </ListState>
        <EditDialog
          open={edit !== null}
          onOpenChange={(o) => !o && setEdit(null)}
          title={edit === 'new' ? t('admin.areas.add') : t('admin.areas.edit')}
          onSave={save}
          errors={{ SERVICE_AREA_EXISTS: 'admin.areas.exists' }}
        >
          <Field label={t('admin.col.name')} required>
            <Input value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label={t('admin.areas.postcodes')} hint={t('admin.areas.postcodesHint')} required>
            <Textarea rows={5} value={form.postcodes} onChange={(e) => setForm({ ...form, postcodes: e.target.value })} />
          </Field>
          <Switch label={t('admin.catalog.active')} checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
        </EditDialog>
      </div>
    </Need>
  );
}
