import { AuthLayout } from '@/components/auth/auth-layout';
import { StaffMessages } from '@/i18n/staff-messages';

export default function DeviceLayout({ children }: LayoutProps<'/[locale]/device'>) {
  return (
    <StaffMessages>
      <AuthLayout brandKey="brand.kitchen" tone="dark">
        {children}
      </AuthLayout>
    </StaffMessages>
  );
}
