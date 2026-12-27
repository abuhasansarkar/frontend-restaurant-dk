import { customerLinks } from '@/lib/app-links';
export function GET() {
  return Response.json(customerLinks(process.env).android);
}
