import { CustomerShell } from '@/components/shell/customer-shell';

export default function CustomerLayout({ children }: LayoutProps<'/[locale]'>) {
  return <CustomerShell>{children}</CustomerShell>;
}
