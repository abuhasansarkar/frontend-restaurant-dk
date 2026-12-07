import { AuthLayout } from '@/components/auth/auth-layout';

export default function DeviceLayout({ children }: LayoutProps<'/[locale]/device'>) {
  return (
    <AuthLayout brandKey="brand.kitchen" tone="dark">
      {children}
    </AuthLayout>
  );
}
