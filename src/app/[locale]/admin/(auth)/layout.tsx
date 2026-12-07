import { AuthLayout } from '@/components/auth/auth-layout';

export default function AdminAuthLayout({ children }: LayoutProps<'/[locale]/admin'>) {
  return <AuthLayout brandKey="brand.admin">{children}</AuthLayout>;
}
