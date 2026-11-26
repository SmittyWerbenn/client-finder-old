import { redirect } from 'next/navigation';
import DevicesPanel from '@/components/DevicesPanel';
import { getSessionUser } from '@/lib/auth';
import { isDemoMode } from '@/lib/demo-mode';

export const dynamic = 'force-dynamic';

export default async function DevicesPage() {
  if (await isDemoMode()) redirect('/console');
  const user = await getSessionUser();
  if (!user) redirect('/console/login');
  if (user.role !== 'SUPERADMIN') redirect('/console?denied=1');
  return <DevicesPanel />;
}
