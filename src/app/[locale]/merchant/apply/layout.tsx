import { AuthLayout } from '@/components/auth/auth-layout';

/** Focus layout for the owner application (M01): no sidebar. */
export default function ApplyLayout({ children }: LayoutProps<'/[locale]/merchant/apply'>) {
  return <AuthLayout brandKey="brand.business">{children}</AuthLayout>;
}
