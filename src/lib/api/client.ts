import createClient, { type Middleware } from 'openapi-fetch';
import type { components, paths } from './schema';
import { toApiError } from './errors';
import { endSupportMode, SUPPORT_SESSION_HEADER, supportHeaderFor } from './support-session';

/**
 * Typed API client generated from the backend OpenAPI document (`npm run api:sync`).
 * Paths include the `/api/v1` prefix, e.g. `api.GET('/api/v1/me/session')`.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export type Schemas = components['schemas'];

const CSRF_COOKIE = 'rdk_csrf';
const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const REFRESH_PATH = '/api/v1/auth/refresh';

function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.split('; ').find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

/** Double-submit CSRF: unsafe requests echo the readable `rdk_csrf` cookie in a header. */
function withCsrf(request: Request): Request {
  if (SAFE_METHODS.has(request.method)) return request;
  const token = readCookie(CSRF_COOKIE);
  if (token) request.headers.set(CSRF_HEADER, token);
  return request;
}

async function problemCode(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.clone().json()) as { code?: unknown };
    return typeof body.code === 'string' ? body.code : undefined;
  } catch {
    return undefined;
  }
}

/** One refresh at a time: parallel 401s wait for the same call. */
let refreshing: Promise<boolean> | null = null;

export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(withCsrf(new Request(`${API_URL}${REFRESH_PATH}`, { method: 'POST', credentials: 'include' })))
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/**
 * Fetch used by the client:
 * - adds the CSRF header;
 * - on `CSRF_INVALID` (first request before the cookie existed) retries once — the failed
 *   response has just set the cookie;
 * - on 401 from a non-auth endpoint, refreshes the session once (15 min access tokens) and retries;
 * - during an admin support session, sends its header on that restaurant's routes and forgets the
 *   session once the API says it has ended.
 */
async function apiFetch(input: Request): Promise<Response> {
  const path = new URL(input.url).pathname;
  // F21: an admin's support session applies to that one restaurant's merchant routes.
  const support = supportHeaderFor(path);
  if (support) input.headers.set(SUPPORT_SESSION_HEADER, support);
  const retryCopy = input.clone();
  let response = await fetch(withCsrf(input));

  if (response.status === 403 && (await problemCode(response)) === 'CSRF_INVALID') {
    response = await fetch(withCsrf(retryCopy.clone()));
  }

  if (response.status === 401 && !path.startsWith('/api/v1/auth/')) {
    if (await refreshSession()) response = await fetch(withCsrf(retryCopy));
  }
  if (support && response.status === 403 && (await problemCode(response)) === 'SUPPORT_SESSION_EXPIRED') endSupportMode();
  return response;
}

/** Failed responses throw an `ApiError`, so TanStack Query sees them as errors. */
const throwOnError: Middleware = {
  async onResponse({ response }) {
    if (!response.ok) throw await toApiError(response);
  },
};

export const api = createClient<paths>({ baseUrl: API_URL, credentials: 'include', fetch: apiFetch });
api.use(throwOnError);
