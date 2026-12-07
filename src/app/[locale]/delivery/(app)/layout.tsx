import { DriverArea } from '@/components/shell/driver-area';
import { DriverShell } from '@/components/shell/driver-shell';

export default function DeliveryLayout({ children }: LayoutProps<'/[locale]/delivery'>) {
  return (
    <DriverArea>
      <DriverShell>{children}</DriverShell>
    </DriverArea>
  );
}
