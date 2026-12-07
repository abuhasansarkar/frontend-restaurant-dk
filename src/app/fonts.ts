import { Inter } from 'next/font/google';

/** Inter with Danish characters (æ ø å) from latin-ext (01 §3). */
export const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-inter',
  display: 'swap',
});
