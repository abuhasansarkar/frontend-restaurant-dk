import { StaffMessages } from '@/i18n/staff-messages';

/** Admin console and its sign-in: the staff messages. */
export default function AdminRootLayout({ children }: LayoutProps<'/[locale]/admin'>) {
  return <StaffMessages>{children}</StaffMessages>;
}
