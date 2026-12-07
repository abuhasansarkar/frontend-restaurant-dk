import { AccountArea } from '@/components/customer/account-area';

/** C11–C17 — the signed-in customer's account pages. */
export default function AccountLayout({ children }: LayoutProps<'/[locale]/account'>) {
  return <AccountArea>{children}</AccountArea>;
}
