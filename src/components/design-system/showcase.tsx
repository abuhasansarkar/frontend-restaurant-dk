'use client';

import { useState, type ReactNode } from 'react';
import { Plus, Search, ShoppingBag, Trash2, Wallet } from 'lucide-react';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  NativeSelect,
  Pagination,
  PermissionState,
  Sheet,
  SheetContent,
  SheetTrigger,
  Skeleton,
  SkeletonText,
  Spinner,
  StatCard,
  StatusChip,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Tooltip,
  toast,
} from '@/components/ui';
import { SkipLink } from '@/components/shell/app-shell';
import { LanguageSwitch } from '@/components/shell/language-switch';
import { useLocale, useT } from '@/i18n/client';
import { formatDate, formatEtaRange, formatMoney, formatPercent, formatRating, formatTime, maskPhone, formatPhone } from '@/lib/format';
import { STATUS_MAP, type StatusDomain } from '@/lib/status';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-6">
      <h2 id={id} className="mb-4 text-h2 font-bold text-ink-900">
        {title}
      </h2>
      {children}
    </section>
  );
}

const SWATCHES = [
  ['brand-500', 'bg-brand-500'],
  ['brand-700', 'bg-brand-700'],
  ['brand-800', 'bg-brand-800'],
  ['brand-100', 'bg-brand-100'],
  ['canvas', 'bg-canvas'],
  ['surface', 'bg-surface'],
  ['ink-900', 'bg-ink-900'],
  ['ink-800', 'bg-ink-800'],
  ['ink-500', 'bg-ink-500'],
  ['border-strong', 'bg-border-strong'],
  ['success', 'bg-success'],
  ['warning', 'bg-warning'],
  ['danger', 'bg-danger'],
  ['info', 'bg-info'],
  ['kds-bg', 'bg-kds-bg'],
  ['kds-accent', 'bg-kds-accent'],
] as const;

// A fixed sample time so server and client render identical text.
const SAMPLE_TIME = '2026-12-07T20:30:00Z';

export function Showcase() {
  const t = useT();
  const locale = useLocale();
  const [page, setPage] = useState(2);
  const [loading, setLoading] = useState(false);

  return (
    <div className="min-h-dvh bg-canvas">
      <SkipLink />
      <header className="border-b border-border-subtle bg-surface">
        <div className="mx-auto flex max-w-[1280px] items-center gap-4 px-6 py-4">
          <div className="flex-1">
            <h1 className="text-h1 font-bold text-ink-900">{t('design.title')}</h1>
            <p className="text-caption text-ink-500">{t('design.intro')}</p>
          </div>
          <LanguageSwitch />
        </div>
      </header>

      <main id="main" className="mx-auto flex max-w-[1280px] flex-col gap-12 px-6 py-10">
        <Section id="colors" title={t('design.colors')}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {SWATCHES.map(([name, cls]) => (
              <div key={name} className="overflow-hidden rounded-md border border-border-subtle bg-surface">
                <div className={`h-14 ${cls}`} />
                <p className="px-2 py-1.5 text-[0.75rem] text-ink-600">{name}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section id="typography" title={t('design.typography')}>
          <Card>
            <CardBody className="flex flex-col gap-2">
              <p className="text-display font-bold">Display 40</p>
              <p className="text-h1 font-bold">Heading 1 · 32</p>
              <p className="text-h2 font-bold">Heading 2 · 24</p>
              <p className="text-h3 font-semibold">Heading 3 · 20</p>
              <p className="text-body-lg">Body large 18 — Æblegrød, rødgrød med fløde, smørrebrød.</p>
              <p className="text-body">Body 16 — Æ Ø Å æ ø å.</p>
              <p className="text-caption text-ink-500">Caption 14</p>
              <p className="tnum text-body">tnum: 1.111,00 · 9.999,99</p>
            </CardBody>
          </Card>
        </Section>

        <Section id="buttons" title={t('design.buttons')}>
          <Card>
            <CardBody className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <Button>Primary</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="dark">Dark</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="danger">
                  <Trash2 />
                  Danger
                </Button>
                <Button variant="link">Link</Button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm">Small 32</Button>
                <Button size="md">Medium 40</Button>
                <Button size="lg">Large 48</Button>
                <Button size="xl">XL 56</Button>
                <Button
                  loading={loading}
                  onClick={() => {
                    setLoading(true);
                    window.setTimeout(() => setLoading(false), 1500);
                  }}
                >
                  {t('common.save')}
                </Button>
                <Button disabled>Disabled</Button>
                <Tooltip content={t('common.search')}>
                  <IconButton label={t('common.search')} variant="outline">
                    <Search />
                  </IconButton>
                </Tooltip>
                <IconButton label="Add" variant="primary">
                  <Plus />
                </IconButton>
              </div>
            </CardBody>
          </Card>
        </Section>

        <Section id="forms" title={t('design.forms')}>
          <Card>
            <CardBody className="grid gap-5 md:grid-cols-2">
              <Field label="E-mail" required hint="name@example.dk">
                <Input type="email" placeholder="name@example.dk" autoComplete="email" />
              </Field>
              <Field label="Telefon" error="Ugyldigt telefonnummer / Invalid phone number">
                <Input type="tel" defaultValue="+45 12" />
              </Field>
              <Field label={t('common.search')} optionalText={t('common.optional')}>
                <Input leading={<Search />} placeholder="Pizza, sushi…" size="lg" />
              </Field>
              <Field label="By / City">
                <NativeSelect defaultValue="kbh">
                  <option value="kbh">København</option>
                  <option value="aar">Aarhus</option>
                  <option value="ode">Odense</option>
                </NativeSelect>
              </Field>
              <Field label="Note" className="md:col-span-2">
                <Textarea placeholder="Ingen løg, tak" />
              </Field>
              <Checkbox label="Husk mig / Remember me" defaultChecked />
              <Switch label="Pause nye ordrer / Pause new orders" description="Kun afhentning" />
            </CardBody>
          </Card>
        </Section>

        <Section id="statuses" title={t('design.statuses')}>
          <Card>
            <CardBody className="flex flex-col gap-4">
              {(Object.keys(STATUS_MAP) as StatusDomain[]).map((domain) => (
                <div key={domain} className="flex flex-col gap-2 md:flex-row md:items-start">
                  <p className="w-36 shrink-0 pt-1 font-mono text-caption text-ink-500">{domain}</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.keys(STATUS_MAP[domain]).map((value) => (
                      <StatusChip key={value} domain={domain} value={value} live={value === 'placed'} />
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap gap-2 border-t border-border-subtle pt-4">
                <Badge tone="neutral">Badge</Badge>
                <Badge tone="success" size="sm">
                  12
                </Badge>
                <StatusChip domain="order" value="unknown_future_status" />
              </div>
            </CardBody>
          </Card>
        </Section>

        <Section id="data" title={t('design.data')}>
          <div className="grid gap-4 md:grid-cols-3">
            <StatCard
              label="Omsætning i dag / Revenue today"
              value={formatMoney(248600, locale)}
              icon={<Wallet />}
              delta={{ text: formatPercent(0.12, locale), direction: 'up', positive: true }}
              comparison="vs. i går"
            />
            <StatCard
              label="Ordrer / Orders"
              value="42"
              icon={<ShoppingBag />}
              delta={{ text: formatPercent(0.05, locale), direction: 'down', positive: false }}
            />
            <Card>
              <CardHeader title="Avatar" />
              <CardBody className="flex items-center gap-3">
                <Avatar name="Mette Hansen" />
                <Avatar name="Lars" size="lg" />
                <Spinner label={t('common.loading')} />
              </CardBody>
            </Card>
          </div>
          <Card className="mt-4">
            <CardBody>
              <Pagination page={page} pageSize={10} total={42} onPageChange={setPage} />
            </CardBody>
          </Card>
        </Section>

        <Section id="formatting" title={t('design.formatting')}>
          <Card>
            <CardBody>
              <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-body">
                <dt className="text-ink-500">formatMoney(8900)</dt>
                <dd className="tnum">{formatMoney(8900, locale)}</dd>
                <dt className="text-ink-500">formatMoney(248600)</dt>
                <dd className="tnum">{formatMoney(248600, locale)}</dd>
                <dt className="text-ink-500">formatTime</dt>
                <dd>{formatTime(SAMPLE_TIME, locale)}</dd>
                <dt className="text-ink-500">formatDate</dt>
                <dd>{formatDate(SAMPLE_TIME, locale)}</dd>
                <dt className="text-ink-500">formatEtaRange</dt>
                <dd>{formatEtaRange(25, 35)}</dd>
                <dt className="text-ink-500">formatPhone / maskPhone</dt>
                <dd>
                  {formatPhone('+4512345678')} · {maskPhone('+4512345678')}
                </dd>
                <dt className="text-ink-500">formatRating / formatPercent</dt>
                <dd>
                  {formatRating(4.6, locale)} · {formatPercent(0.12, locale)}
                </dd>
              </dl>
            </CardBody>
          </Card>
        </Section>

        <Section id="feedback" title={t('design.feedback')}>
          <div className="flex flex-col gap-3">
            <Alert tone="info" title="Info">
              Leveringszonen er opdateret.
            </Alert>
            <Alert tone="success">Gemt / Saved</Alert>
            <Alert tone="warning" title="Bemærk">
              Restauranten lukker kl. 21.30.
            </Alert>
            <Alert
              tone="danger"
              title={t('system.errorTitle')}
              action={
                <Button size="sm" variant="outline">
                  {t('common.retry')}
                </Button>
              }
            >
              {t('system.errorBody')}
            </Alert>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Card>
              <EmptyState title="Ingen ordrer endnu" body="Nye ordrer vises her." />
            </Card>
            <Card>
              <ErrorState onRetry={() => undefined} />
            </Card>
            <Card>
              <PermissionState variant="section" />
            </Card>
          </div>
          <Card className="mt-4">
            <CardBody className="flex gap-4">
              <Skeleton className="size-16 shrink-0" />
              <SkeletonText lines={3} className="flex-1" />
            </CardBody>
          </Card>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => toast.success({ title: 'Gemt / Saved' })}>
              Toast success
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                toast.error({
                  title: t('system.errorTitle'),
                  description: t('system.errorBody'),
                  action: { label: t('common.retry'), onClick: () => undefined },
                })
              }
            >
              Toast error
            </Button>
          </div>
        </Section>

        <Section id="overlays" title={t('design.overlays')}>
          <div className="flex flex-wrap gap-3">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">Dialog</Button>
              </DialogTrigger>
              <DialogContent
                title="Afvis ordre #A-1042?"
                description="Kunden får besked med det samme."
                footer={
                  <>
                    <DialogClose asChild>
                      <Button variant="outline">{t('common.cancel')}</Button>
                    </DialogClose>
                    <Button variant="danger">{t('common.confirm')}</Button>
                  </>
                }
              >
                <Field label="Årsag / Reason" required>
                  <NativeSelect defaultValue="">
                    <option value="" disabled>
                      —
                    </option>
                    <option>For travlt / Too busy</option>
                    <option>Udsolgt / Sold out</option>
                  </NativeSelect>
                </Field>
              </DialogContent>
            </Dialog>
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline">Sheet</Button>
              </SheetTrigger>
              <SheetContent title="#A-1043" description="Margherita + Tiramisu" footer={<Button block>{t('common.save')}</Button>}>
                <p className="tnum text-body">{formatMoney(13400, locale)}</p>
              </SheetContent>
            </Sheet>
          </div>
          <Tabs defaultValue="a" className="mt-6">
            <TabsList>
              <TabsTrigger value="a">{t('status.order.placed')}</TabsTrigger>
              <TabsTrigger value="b">{t('status.order.preparing')}</TabsTrigger>
              <TabsTrigger value="c">{t('status.order.ready')}</TabsTrigger>
            </TabsList>
            <TabsContent value="a">A</TabsContent>
            <TabsContent value="b">B</TabsContent>
            <TabsContent value="c">C</TabsContent>
          </Tabs>
        </Section>
      </main>
    </div>
  );
}
