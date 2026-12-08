import { StaffMessages } from '@/i18n/staff-messages';

/** Driver app and its sign-in: the staff messages. */
export default function DeliveryRootLayout({ children }: LayoutProps<'/[locale]/delivery'>) {
  return <StaffMessages>{children}</StaffMessages>;
}
