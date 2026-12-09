'use client';

import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * False on the server and during hydration, true afterwards. For views whose data may already sit in
 * the client cache before they hydrate (the header loads the cart first): render the same skeleton
 * the server sent until hydration is done, or React reports a mismatch.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
