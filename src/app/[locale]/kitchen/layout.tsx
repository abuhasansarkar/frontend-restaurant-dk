import { StaffMessages } from '@/i18n/staff-messages';

/** Kitchen screen: the staff messages. */
export default function KitchenRootLayout({ children }: LayoutProps<'/[locale]/kitchen'>) {
  return <StaffMessages>{children}</StaffMessages>;
}
