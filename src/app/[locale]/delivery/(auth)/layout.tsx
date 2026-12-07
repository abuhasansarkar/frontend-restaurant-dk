import { AuthLayout } from '@/components/auth/auth-layout';

export default function DriverAuthLayout({ children }: LayoutProps<'/[locale]/delivery'>) {
  return <AuthLayout brandKey="brand.driver">{children}</AuthLayout>;
}
