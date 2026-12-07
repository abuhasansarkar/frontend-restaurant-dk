import { AuthLayout } from '@/components/auth/auth-layout';

export default function PublicAuthLayout({ children }: LayoutProps<'/[locale]'>) {
  return <AuthLayout>{children}</AuthLayout>;
}
