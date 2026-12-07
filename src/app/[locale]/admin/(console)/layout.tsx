import { AdminArea } from '@/components/shell/admin-area';

export default function AdminConsoleLayout({ children }: LayoutProps<'/[locale]/admin'>) {
  return <AdminArea>{children}</AdminArea>;
}
