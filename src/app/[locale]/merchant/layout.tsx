import { StaffMessages } from '@/i18n/staff-messages';

/** Merchant back office, application and onboarding: the staff messages. */
export default function MerchantRootLayout({ children }: LayoutProps<'/[locale]/merchant'>) {
  return <StaffMessages>{children}</StaffMessages>;
}
