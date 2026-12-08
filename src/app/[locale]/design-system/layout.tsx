import { StaffMessages } from '@/i18n/staff-messages';

/** Design system showcase: the staff messages it demonstrates. */
export default function DesignSystemLayout({ children }: LayoutProps<'/[locale]/design-system'>) {
  return <StaffMessages>{children}</StaffMessages>;
}
