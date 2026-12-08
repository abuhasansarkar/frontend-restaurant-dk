import { notFound } from 'next/navigation';

/**
 * Target of the proxy's rewrite for paths that match no page (src/proxy.ts). It calls `notFound()`
 * while prerendering, so the response is a real 404 with the localized not-found page. A 404 thrown
 * inside a streamed page (e.g. an unknown `[city]`) would keep status 200 with only a noindex tag.
 */
export default function NotFoundRoute() {
  notFound();
}
