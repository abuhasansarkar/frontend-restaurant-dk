'use client';

import './globals.css';
import { inter } from './fonts';

/**
 * Last-resort error page when the root layout itself fails. Providers are not available,
 * so the copy is inline in both languages.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error && typeof error === 'object' && 'digest' in error ? String(error.digest) : undefined;
  return (
    <html lang="da" className={inter.variable}>
      <body>
        <title>Noget gik galt · Something went wrong</title>
        <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 text-center">
          <h1 className="text-h1 font-bold text-ink-900">Noget gik galt</h1>
          <p className="mt-1 text-body-lg text-ink-600" lang="en">
            Something went wrong
          </p>
          {digest ? <p className="mt-3 font-mono text-caption text-ink-500">Ref: {digest}</p> : null}
          <button
            type="button"
            onClick={() => retry()}
            className="mt-6 inline-flex h-12 items-center rounded-md bg-brand-700 px-5 font-semibold text-white hover:bg-brand-800"
          >
            Prøv igen · Try again
          </button>
        </main>
      </body>
    </html>
  );
}
