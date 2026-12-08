import './globals.css';
import type { Metadata } from 'next';
import Link from 'next/link';
import { inter } from './fonts';

export const metadata: Metadata = {
  title: 'Siden findes ikke · Page not found',
  robots: { index: false },
};

/** 404 for URLs that match no route at all. No locale is known here, so it is bilingual. */
export default function GlobalNotFound() {
  return (
    <html lang="da" className={inter.variable}>
      <body>
        <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 text-center">
          <p className="text-caption font-semibold tracking-wide text-brand-800">404</p>
          <h1 className="mt-1 text-h1 font-bold text-ink-900">Siden findes ikke</h1>
          <p className="mt-1 text-body-lg text-ink-600" lang="en">
            Page not found
          </p>
          <div className="mt-6 flex gap-3">
            <Link href="/" className="inline-flex h-12 items-center rounded-md bg-brand-700 px-5 font-semibold text-white hover:bg-brand-800">
              Gå til forsiden
            </Link>
            <Link
              href="/en"
              lang="en"
              className="inline-flex h-12 items-center rounded-md border border-border-strong bg-surface px-5 font-semibold text-ink-900 hover:bg-surface-sunken"
            >
              Go to the home page
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
