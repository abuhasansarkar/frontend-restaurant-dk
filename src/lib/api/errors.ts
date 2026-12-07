/** RFC 9457 problem details, as every backend error is sent (`application/problem+json`). */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  errors?: Array<{ path: string; message: string; code?: string }>;
  requestId?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly problem: ProblemDetails;
  /** `x-request-id`, shown to users as the error reference. */
  readonly requestId?: string;
  /** Seconds from `Retry-After` on 429/503. */
  readonly retryAfter?: number;

  constructor(problem: ProblemDetails, requestId?: string, retryAfter?: number) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
    this.status = problem.status;
    this.code = problem.code;
    this.problem = problem;
    this.requestId = problem.requestId ?? requestId;
    this.retryAfter = retryAfter;
  }

  /** Field errors keyed by path, ready for react-hook-form `setError`. */
  fieldErrors(): Record<string, string> {
    return Object.fromEntries((this.problem.errors ?? []).map((e) => [e.path, e.message]));
  }
}

export const isApiError = (error: unknown): error is ApiError => error instanceof ApiError;

/** Turn any failed response into an ApiError, even when the body is not problem+json. */
export async function toApiError(response: Response): Promise<ApiError> {
  const requestId = response.headers.get('x-request-id') ?? undefined;
  const retry = Number(response.headers.get('Retry-After'));
  const retryAfter = Number.isFinite(retry) && retry > 0 ? retry : undefined;
  let problem: ProblemDetails | undefined;
  try {
    const body: unknown = await response.clone().json();
    if (body && typeof body === 'object' && 'status' in body && 'title' in body) {
      problem = body as ProblemDetails;
    }
  } catch {
    // Not JSON (proxy error page, network gateway…).
  }
  return new ApiError(
    problem ?? {
      type: 'about:blank',
      title: response.statusText || 'Request failed',
      status: response.status,
      code: `HTTP_${response.status}`,
    },
    requestId,
    retryAfter,
  );
}
