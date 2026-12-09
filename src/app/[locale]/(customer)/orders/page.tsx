import { redirect } from 'next/navigation';
import { isLocale, localizePath } from '@/i18n/config';

/** `/orders` is a natural guess for the order history: send it to the account page that has it. */
export default async function OrdersIndexPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect(localizePath(isLocale(locale) ? locale : 'da', '/account/orders'));
}
