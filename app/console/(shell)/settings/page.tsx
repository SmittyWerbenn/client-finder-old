import { redirect } from 'next/navigation';
import SettingsPanel from '@/components/SettingsPanel';
import { getSessionUser } from '@/lib/auth';
import { isDemoMode } from '@/lib/demo-mode';
import { getUserSettings } from '@/lib/repositories/settings';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  if (await isDemoMode()) redirect('/console');
  const user = await getSessionUser();
  if (!user) redirect('/console/login');
  const settings = await getUserSettings(user.id);
  return <SettingsPanel initial={settings} canManageDevices={user.role === 'SUPERADMIN'} />;
}
