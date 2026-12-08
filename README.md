# Frontend

Next.js 16.5 (App Router, Cache Components) + Tailwind v4. Built from the design blueprint in [`docs/frontend-ui-design/`](../docs/frontend-ui-design/README.md).

## Run

```bash
cp .env.example .env.local   # NEXT_PUBLIC_API_URL, NEXT_PUBLIC_BRAND_NAME
npm install
npm run dev                  # http://localhost:3000
```

| Script | What it does |
|---|---|
| `npm run typecheck` | `next typegen` + `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run build` | Production build |
| `npm run api:sync` | Export the backend OpenAPI document and regenerate `src/lib/api/schema.d.ts` |

## Layout

| Path | Contents |
|---|---|
| `src/app/[locale]/…` | Routes. The root layout lives under `[locale]` (`da`, `en`). |
| `src/proxy.ts` | Locale routing: Danish has no URL prefix (`/cart` → `[locale]=da`), `/da/*` redirects to `/*`, `/en/*` passes through. |
| `src/i18n/` | Locale config, `da.json` / `en.json` dictionaries, `getT()` (server) and `useT()` (client). `{brand}` in any message is the product name. |
| `src/lib/format.ts` | Money in øre, time, date, phone, rating and percent formatting (01 §11). The time zone is always explicit. |
| `src/lib/status.ts` | The one status map: tone and icon for every backend enum (01 §4). |
| `src/lib/api/` | Typed `openapi-fetch` client: cookies, double-submit CSRF header, and `ApiError` from problem+json. |
| `src/components/ui/` | Base components (02). |
| `src/components/shell/` | AppShell (merchant/admin), CustomerShell, KdsShell, DriverShell, navigation config, and the per-area guards (`MerchantArea`, `AdminArea`, `DriverArea`, `KitchenArea`). |
| `src/components/auth/` | Sign-in, register, email code, reset, invite and device pairing forms; OtpInput, PasswordInput, RequireSession. |
| `src/lib/auth/` | `useSession()` (`GET /me/session`), landing page per role, safe `next`, logout. |
| `src/components/customer/` | Customer ordering: address search and pill, restaurant cards and listing, restaurant page and menu, item dialog, cart, checkout (with SMS phone check), order tracking and history, search, the account area (favourites, profile, addresses, notifications, privacy, reviews), help and legal pages, city landing pages. |
| `src/lib/customer/` | Customer data: chosen address and mode (`localStorage`), restaurants and menu, cart (TanStack Query, writes store the returned cart), quote and checkout, error copy. |
| `src/components/merchant/` | Merchant back office: dashboard, live order board (tickets, alarm, pause), order detail, order history, menu overview, item editor, option groups, combos and menu import, settings (profile, opening hours, delivery zones, delivery & pickup, devices, business details, my notifications), the owner application and go-live checklist, staff, coupons, reviews, reports, payments (overview, statements, terminal matching, refunds), ticket printing, delivery (dispatch, drivers, cash reconciliation), activity log, and the shared order actions (accept, reject, status, payment and handover, driver, refund). |
| `src/components/kitchen/` | Kitchen display (P04). |
| `src/components/admin/` | Admin console: dashboard and global search; applications, merchants, restaurants, terminal import and menu import; orders and checkouts with timeline, cancel and refund; customers (block); complaints; review moderation; support sessions; cuisines, banners and service areas; admin users, platform settings, notification templates, audit log, DAC7 export and the outbox. Shared pieces: permission guard, reason dialog, tables, pager. |
| `src/components/driver/` | Driver PWA: task list and task detail with the next-step button, delivery failed, payment and complete (cash, card, split), shift start/end with totals, history. |
| `src/lib/merchant/` | Merchant data: orders (queries, actions, `restaurant:{rid}` room), kitchen queue (`kitchen:{rid}` room, wake lock), menu (optimistic availability and ordering), image upload (presign → storage → poll), restaurant settings and delivery zones, staff and devices, coupons, reports and file downloads, delivery (shifts, dispatch groups, cash tolerance), alarm and per-second clock, device settings (volume, auto-print), onboarding (CVR check, application, go-live checklist), error copy. |
| `src/lib/admin/` | Admin data: role → permission map (as the backend), response shapes the OpenAPI document leaves untyped, query keys and hooks for every admin list and detail, error copy. |
| `src/lib/driver/` | Driver data: active tasks, history pages, task, current shifts, `user:{id}` room, step/complete/fail/shift actions with idempotency keys, amount due and shift totals, error copy. |
| `src/lib/site.ts` | Public origin (`NEXT_PUBLIC_SITE_URL`), absolute URLs and hreflang alternates for metadata, the sitemap and JSON-LD. |
| `src/app/sitemap.ts`, `robots.ts`, `manifest.ts`, `icons/[file]` | Metadata routes: sitemap (hourly), robots (closed outside production), web manifest and generated app icons. `src/lib/customer/seo.ts` holds the cached server reads and the schema.org `Restaurant` builder. |
| `src/lib/realtime.ts` | One Socket.IO connection to `/rt`; `joinRoom()` re-joins after reconnects. |

## Conventions

- Next 16.5 has breaking changes: read `node_modules/next/dist/docs/` before using an API (see `AGENTS.md`).
- Client components that read the URL (`usePathname`, `useParams`, `useSearchParams`) must render inside `<Suspense>`. Use `usePublicPath()` for the locale-free path; it is the same on the server and in the browser.
- Do not read the current time during render. Use `useSyncExternalStore` (see the KDS clock) or a `'use cache'` function.
- `/design-system` shows every Phase 1 component (noindex).
- Auth is cookie-based (`rdk_access` 15 min, `rdk_refresh`). The API client refreshes once on a 401 and retries; it also retries once on `CSRF_INVALID`. The backend and frontend must share a cookie site (`localhost` in development, `COOKIE_DOMAIN` in production).
- Layouts must always render `children` (Next checks every segment for instant navigation). Guarded areas therefore publish their state from the layout (`AreaFrame`, or `AccountArea` for the customer account) and each page wraps its content in `AreaGate` / `AccountGate`. Never import `@/i18n/server` from a module a client component imports.
- Area guards run in the browser and only decide what to show; the API enforces every permission. Merchant menus use the permissions from `GET /merchant/me`.
- Auth routes match the links in the backend's emails: `/verify?token=`, `/reset?token=`, `/staff/invite?token=`.
- The customer's address and delivery/pickup mode are browser state (`rdk.location.v1`), so customer pages fetch in the browser; the cart's delivery address is kept in step with it.
- Placing a checkout sends an `idempotency-key`; it is kept for a retry after a 503 or `IDEMPOTENCY_IN_PROGRESS` and renewed otherwise.
- Order tracking joins `checkout:{id}` and refetches on `order.updated` (and on reconnect); it polls every 30 s only while the socket is down.
- Legal texts (`src/content/legal.ts`) are drafts; set `NEXT_PUBLIC_LEGAL_APPROVED=true` once approved to remove the draft notice. `NEXT_PUBLIC_SUPPORT_EMAIL` shows a contact address on `/help`.
- Merchant pages read the restaurant and the viewer's permissions with `useMerchant()` (from `MerchantArea`) and wrap content in `<Permitted permission=…>`. Order lists refetch on every `restaurant:{rid}` event and on reconnect; every action sends the order's `version`.
- Messages support one plural form: `{count, plural, one {# vare} other {# varer}}`.
