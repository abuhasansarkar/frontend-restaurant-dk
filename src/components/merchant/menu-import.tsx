'use client';

import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Download, FileUp, RotateCcw, TriangleAlert } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { api, type Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { cn } from '@/lib/cn';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { menuKey } from '@/lib/merchant/menu';
import { combosKey } from '@/lib/merchant/combos';
import { useHref, useT } from '@/i18n/client';

type Result = Schemas['MenuImportResult'];
type Mode = 'merge' | 'replace';
type Format = 'csv' | 'json';
interface RowError {
  row?: number;
  path?: string;
  message: string;
}
interface Loaded {
  name: string;
  size: number;
  format: Format;
  text: string;
}

/** The backend's import body limit. */
const MAX_BYTES = 2 * 1024 * 1024;

const CSV_TEMPLATE = [
  'category;sku;name_da;name_en;description_da;price;vat_percent;allergens;dietary;variants;modifier_groups;delivery;pickup',
  'Pizza;PZ1;Margherita;Margherita;Tomat og mozzarella;89,00;25;"gluten;milk";vegetarian;"Lille=79;Stor=99*";;yes;yes',
  'Drikke;DR1;Danskvand 0,5 l;Sparkling water 0.5 l;;25,00;25;none;vegan;;;yes;yes',
  'Desserter;DS1;Tiramisu;Tiramisu;;59,50;25;"gluten;eggs;milk;nuts:may_contain";vegetarian;;;yes;yes',
].join('\r\n');

const JSON_EXAMPLE = {
  modifierGroups: [
    {
      code: 'dressing',
      nameDa: 'Vælg dressing',
      nameEn: 'Choose dressing',
      minSelect: 1,
      maxSelect: 1,
      options: [{ nameDa: 'Hvidløg', nameEn: 'Garlic' }, { nameDa: 'Chili' }],
    },
  ],
  categories: [
    {
      nameDa: 'Pizza',
      nameEn: 'Pizza',
      items: [
        {
          sku: 'PZ1',
          nameDa: 'Margherita',
          nameEn: 'Margherita',
          priceOre: 8900,
          allergens: [
            { code: 'gluten', level: 'contains' },
            { code: 'milk', level: 'contains' },
          ],
          dietaryFlags: ['vegetarian'],
          variants: [
            { nameDa: 'Lille', priceOre: 7900 },
            { nameDa: 'Stor', priceOre: 9900, isDefault: true },
          ],
          modifierGroups: ['dressing'],
        },
      ],
    },
  ],
};

function download(name: string, text: string, type: string) {
  // BOM so Excel opens æøå correctly.
  const blob = new Blob([type === 'text/csv' ? '﻿' + text : text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const csvCell = (v: string | number | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;

/** M11 — upload a CSV or JSON menu, check it (dry run), then import. Nothing is written before the check is confirmed. */
export function MenuImport() {
  const t = useT();
  const href = useHref();
  const { rid } = useMerchant();
  const menuHref = href(`/merchant/${rid}/menu`);
  return (
    <MenuImportFlow
      rid={rid}
      menuHref={menuHref}
      header={
        <PageHeader
          className="mb-0"
          title={t('merchant.import.title')}
          description={t('merchant.import.intro')}
          breadcrumb={[{ label: t('nav.menu'), href: menuHref }, { label: t('merchant.import.title') }]}
          backHref={menuHref}
          backLabel={t('nav.menu')}
        />
      }
    />
  );
}

/**
 * The upload → check → import flow for one restaurant. `admin` sends it through the admin API
 * (AD13, onboarding team); `menuHref` is where "to the menu" leads (null: no link).
 */
export function MenuImportFlow({ rid, header, menuHref, admin = false }: { rid: string; header: ReactNode; menuHref: string | null; admin?: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<Loaded | null>(null);
  const [mode, setMode] = useState<Mode>('merge');
  const [check, setCheck] = useState<{ result: Result | null; errors: RowError[] } | null>(null);
  const [done, setDone] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const step = done ? 3 : check ? 2 : 1;

  async function load(f: File | undefined) {
    setError(null);
    setCheck(null);
    setDone(null);
    if (!f) return;
    const format: Format | null =
      /\.json$/i.test(f.name) || f.type === 'application/json' ? 'json' : /\.(csv|txt)$/i.test(f.name) || f.type.includes('csv') ? 'csv' : null;
    if (!format) return setError(t('merchant.import.wrongType'));
    if (f.size > MAX_BYTES) return setError(t('merchant.import.tooLarge'));
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()).replace(/^﻿/, '');
    } catch {
      return setError(t('merchant.import.notUtf8'));
    }
    if (format === 'json') {
      try {
        JSON.parse(text);
      } catch {
        return setError(t('merchant.import.badJson'));
      }
    }
    setFile({ name: f.name, size: f.size, format, text });
  }

  async function send(dryRun: boolean): Promise<Result> {
    const init = {
      body: (file!.format === 'json' ? JSON.parse(file!.text) : file!.text) as never,
      headers: { 'content-type': file!.format === 'json' ? 'application/json' : 'text/csv' },
      bodySerializer: (body: unknown) => (typeof body === 'string' ? body : JSON.stringify(body)),
    };
    const query = { dryRun: String(dryRun) as never, mode };
    const { data } = admin
      ? await api.POST('/api/v1/admin/restaurants/{id}/menu/import', { ...init, params: { path: { id: rid }, query } })
      : await api.POST('/api/v1/merchant/restaurants/{restaurantId}/menu/import', { ...init, params: { path: { restaurantId: rid }, query } });
    return data as Result;
  }

  async function runCheck() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      setCheck({ result: await send(true), errors: [] });
    } catch (err) {
      if (isApiError(err) && err.code === 'IMPORT_INVALID') setCheck({ result: null, errors: (err.problem.errors ?? []) as RowError[] });
      else setError(merchantErrorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    setConfirmReplace(false);
    setBusy(true);
    setError(null);
    try {
      const result = await send(false);
      setDone(result);
      await queryClient.invalidateQueries({ queryKey: menuKey(rid) });
      await queryClient.invalidateQueries({ queryKey: combosKey(rid) });
      toast.success({ title: t('merchant.import.doneToast') });
    } catch (err) {
      if (isApiError(err) && err.code === 'IMPORT_INVALID') setCheck({ result: null, errors: (err.problem.errors ?? []) as RowError[] });
      else setError(merchantErrorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  function restart() {
    setFile(null);
    setCheck(null);
    setDone(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  const steps = [t('merchant.import.step.upload'), t('merchant.import.step.check'), t('merchant.import.step.import')];
  const result = check?.result;
  const deleted = result?.items.deleted ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-[60rem] flex-col gap-6">
      {header}

      <ol aria-label={t('merchant.import.progress', { step, total: 3 })} className="flex flex-wrap items-center gap-2">
        {steps.map((label, i) => {
          const n = i + 1;
          const state = n < step ? 'done' : n === step ? 'current' : 'todo';
          return (
            <li key={label} aria-current={state === 'current' ? 'step' : undefined} className="flex items-center gap-2">
              <span
                className={cn(
                  'inline-flex size-7 items-center justify-center rounded-full text-caption font-bold',
                  state === 'done' && 'bg-success text-white',
                  state === 'current' && 'bg-ink-900 text-white',
                  state === 'todo' && 'border border-border-strong text-ink-600',
                )}
              >
                {state === 'done' ? <CircleCheck aria-hidden className="size-4" /> : n}
              </span>
              <span className={cn('text-body', state === 'current' ? 'font-semibold text-ink-900' : 'text-ink-600')}>{label}</span>
              {n < 3 ? <span aria-hidden className="mx-1 h-px w-8 bg-border-strong" /> : null}
            </li>
          );
        })}
      </ol>

      <FormError message={error} />

      {step === 1 ? (
        <section aria-labelledby="import-upload" className="flex flex-col gap-5 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
          <h2 id="import-upload" className="text-h3 font-bold text-ink-900">
            {t('merchant.import.step.upload')}
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => download('menu-skabelon.csv', CSV_TEMPLATE, 'text/csv')}>
              <Download aria-hidden />
              {t('merchant.import.csvTemplate')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => download('menu-eksempel.json', JSON.stringify(JSON_EXAMPLE, null, 2), 'application/json')}
            >
              <Download aria-hidden />
              {t('merchant.import.jsonExample')}
            </Button>
          </div>
          <details className="rounded-md bg-surface-sunken px-4 py-3 text-caption text-ink-800">
            <summary className="cursor-pointer font-semibold text-ink-900">{t('merchant.import.guideTitle')}</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>{t('merchant.import.guide.columns')}</li>
              <li>{t('merchant.import.guide.price')}</li>
              <li>{t('merchant.import.guide.allergens')}</li>
              <li>{t('merchant.import.guide.variants')}</li>
              <li>{t('merchant.import.guide.sku')}</li>
            </ul>
          </details>

          <input
            ref={inputRef}
            id="import-file"
            type="file"
            tabIndex={-1}
            aria-label={t('merchant.import.title')}
            accept=".csv,.json,.txt,text/csv,application/json"
            className="sr-only"
            onChange={(e) => void load(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void load(e.dataTransfer.files[0]);
            }}
            className={cn(
              'flex min-h-36 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
              dragging ? 'border-brand-600 bg-brand-50' : 'border-border-strong hover:border-brand-600',
            )}
          >
            <FileUp aria-hidden className="size-8 text-ink-600" />
            {file ? (
              <>
                <span className="text-body font-semibold text-ink-900">{file.name}</span>
                <span className="text-caption text-ink-600">
                  {t('merchant.import.fileInfo', { kb: Math.max(1, Math.round(file.size / 1024)), format: file.format.toUpperCase() })} ·{' '}
                  {t('merchant.import.change')}
                </span>
              </>
            ) : (
              <>
                <span className="text-body font-semibold text-ink-900">{t('merchant.import.drop')}</span>
                <span className="text-caption text-ink-600">{t('merchant.import.dropHint')}</span>
              </>
            )}
          </button>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-body font-semibold text-ink-900">{t('merchant.import.mode')}</legend>
            {(['merge', 'replace'] as const).map((m) => (
              <label key={m} className="flex cursor-pointer items-start gap-3 rounded-md border border-border-subtle px-4 py-3 has-[:checked]:border-brand-600">
                <input type="radio" name="import-mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="mt-1 size-4 accent-brand-700" />
                <span>
                  <span className="block text-body font-semibold text-ink-900">{t(`merchant.import.modes.${m}`)}</span>
                  <span className="block text-caption text-ink-600">{t(`merchant.import.modes.${m}Body`)}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <Button className="self-end" disabled={!file} loading={busy} onClick={runCheck}>
            {t('merchant.import.runCheck')}
          </Button>
        </section>
      ) : null}

      {step === 2 && check ? (
        <section aria-labelledby="import-check" className="flex flex-col gap-5 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
          <div>
            <h2 id="import-check" className="text-h3 font-bold text-ink-900">
              {t('merchant.import.step.check')}
            </h2>
            <p className="text-caption text-ink-600">
              {file?.name} · {t(`merchant.import.modes.${mode}`)}
            </p>
          </div>
          {result ? (
            <>
              <Summary result={result} />
              {result.undeclaredAllergens ? <Alert tone="warning">{t('merchant.import.undeclared', { count: result.undeclaredAllergens })}</Alert> : null}
              {mode === 'replace' && deleted ? <Alert tone="danger">{t('merchant.import.replaceWarn', { count: deleted })}</Alert> : null}
              <Alert tone="info">{t('merchant.import.nothingYet')}</Alert>
            </>
          ) : (
            <ErrorTable errors={check.errors} />
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={restart}>
              <RotateCcw aria-hidden />
              {result ? t('merchant.import.otherFile') : t('merchant.import.fixAndRetry')}
            </Button>
            {result ? (
              <Button
                loading={busy}
                variant={mode === 'replace' && deleted ? 'danger' : 'primary'}
                onClick={() => (mode === 'replace' && deleted ? setConfirmReplace(true) : apply())}
              >
                {t('merchant.import.apply')}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      {step === 3 && done ? (
        <section aria-labelledby="import-done" className="flex flex-col gap-5 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
          <h2 id="import-done" className="flex items-center gap-2 text-h3 font-bold text-ink-900">
            <CircleCheck aria-hidden className="size-6 text-success" />
            {t('merchant.import.doneTitle')}
          </h2>
          <Summary result={done} />
          {done.undeclaredAllergens ? <Alert tone="warning">{t('merchant.import.undeclaredDone', { count: done.undeclaredAllergens })}</Alert> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={restart}>
              {t('merchant.import.another')}
            </Button>
            {menuHref ? (
              <Button asChild>
                <Link href={menuHref}>{t('merchant.import.toMenu')}</Link>
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      <Dialog open={confirmReplace} onOpenChange={setConfirmReplace}>
        <DialogContent
          size="sm"
          title={t('merchant.import.replaceTitle')}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy} onClick={apply}>
                {t('merchant.import.replaceConfirm', { count: deleted })}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.import.replaceWarn', { count: deleted })}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Summary({ result }: { result: Result }) {
  const t = useT();
  const stats = [
    { label: t('merchant.import.stat.created'), value: result.items.created },
    { label: t('merchant.import.stat.updated'), value: result.items.updated },
    { label: t('merchant.import.stat.unchanged'), value: result.items.unchanged },
    { label: t('merchant.import.stat.deleted'), value: result.items.deleted, danger: result.items.deleted > 0 },
  ];
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-md border border-border-subtle px-4 py-3">
            <dt className="text-caption text-ink-600">{s.label}</dt>
            <dd className={cn('tnum text-h2 font-bold', s.danger ? 'text-danger-ink' : 'text-ink-900')}>{s.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-caption text-ink-600">
        {t('merchant.import.alsoCategories', { created: result.categories.created, updated: result.categories.updated })} ·{' '}
        {t('merchant.import.alsoGroups', { created: result.modifierGroups.created, updated: result.modifierGroups.updated })}
      </p>
    </div>
  );
}

function ErrorTable({ errors }: { errors: RowError[] }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="danger" title={t('merchant.import.errorsTitle', { count: errors.length })}>
        {t('merchant.import.errorsBody')}
      </Alert>
      <div className="overflow-x-auto rounded-md border border-border-subtle">
        <table className="w-full text-left text-body">
          <caption className="sr-only">{t('merchant.import.errorsTitle', { count: errors.length })}</caption>
          <thead className="bg-surface-sunken text-caption text-ink-600">
            <tr>
              <th scope="col" className="px-3 py-2 font-semibold">
                {t('merchant.import.col.row')}
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                {t('merchant.import.col.field')}
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                {t('merchant.import.col.message')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {errors.map((e, i) => (
              <tr key={i}>
                <td className="tnum px-3 py-2 align-top text-ink-900">{e.row ?? t('merchant.import.wholeFile')}</td>
                <td className="px-3 py-2 align-top font-mono text-caption text-ink-800">{e.path ?? '–'}</td>
                <td className="px-3 py-2 align-top text-ink-900">
                  <span className="inline-flex items-start gap-1.5">
                    <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger-ink" />
                    {e.message}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {errors.length > 1 ? (
        <Button
          variant="link"
          className="self-start"
          onClick={() =>
            download(
              'import-fejl.csv',
              ['row;field;message', ...errors.map((e) => [csvCell(e.row), csvCell(e.path), csvCell(e.message)].join(';'))].join('\r\n'),
              'text/csv',
            )
          }
        >
          <Download aria-hidden />
          {t('merchant.import.downloadErrors')}
        </Button>
      ) : null}
    </div>
  );
}
