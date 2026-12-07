import { QueryClient } from '@tanstack/react-query';
import { isApiError } from './api/errors';

/** Defaults from docs/frontend-ui-design/11 §1: don't retry client errors, retry network/5xx twice. */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        retry: (failureCount, error) => {
          if (isApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 429) {
            return false;
          }
          return failureCount < 2;
        },
      },
      mutations: { retry: false },
    },
  });
}
