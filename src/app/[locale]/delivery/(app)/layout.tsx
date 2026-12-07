import { DriverArea } from '@/components/shell/driver-area';

export default function DeliveryLayout({ children }: LayoutProps<'/[locale]/delivery'>) {
  return <DriverArea>{children}</DriverArea>;
}
