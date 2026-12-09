import { AuthLayout } from '@/components/auth/auth-layout';

/** The business portal's sign-in and sign-up pages: no back-office shell. */
export default function MerchantAuthLayout({ children }: LayoutProps<'/[locale]/merchant'>) {
  return <AuthLayout brandKey="brand.business">{children}</AuthLayout>;
}
