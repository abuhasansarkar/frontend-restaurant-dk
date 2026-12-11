import type { ReactNode } from 'react';

/**
 * Re-mounted on every navigation between customer pages, so each page fades in softly. Opacity only:
 * a transform here would become the containing block of the page's fixed bars (cart bar, dialogs).
 */
export default function CustomerTemplate({ children }: { children: ReactNode }) {
  return <div className="animate-page-in">{children}</div>;
}
