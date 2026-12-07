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

## Conventions

- Next 16.5 has breaking changes: read `node_modules/next/dist/docs/` before using an API (see `AGENTS.md`).
- Client components that read the URL (`usePathname`, `useParams`, `useSearchParams`) must render inside `<Suspense>`. Use `usePublicPath()` for the locale-free path; it is the same on the server and in the browser.
- Do not read the current time during render. Use `useSyncExternalStore` (see the KDS clock) or a `'use cache'` function.
- `/design-system` shows every Phase 1 component (noindex).
- Auth is cookie-based (`rdk_access` 15 min, `rdk_refresh`). The API client refreshes once on a 401 and retries; it also retries once on `CSRF_INVALID`. The backend and frontend must share a cookie site (`localhost` in development, `COOKIE_DOMAIN` in production).
- Area guards run in the browser and only decide what to show; the API enforces every permission. Merchant menus use the permissions from `GET /merchant/me`.
- Auth routes match the links in the backend's emails: `/verify?token=`, `/reset?token=`, `/staff/invite?token=`.
