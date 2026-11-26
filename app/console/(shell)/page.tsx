import { redirect } from 'next/navigation';
import SearchWorkspace from '@/components/SearchWorkspace';
import { getUsageSnapshot } from '@/lib/api-tracker';
import { getSessionUser } from '@/lib/auth';
import { DEMO_CATEGORIES, DEMO_LEADS, DEMO_USAGE, DEMO_USER } from '@/lib/demo-data';
import { isDemoMode } from '@/lib/demo-mode';
import { buildTemplates } from '@/lib/outreach';
import { listCategoriesFor } from '@/lib/repositories/categories';
import { getUserSettings } from '@/lib/repositories/settings';
import { listLeads } from '@/lib/repositories/leads';

export const dynamic = 'force-dynamic';

export default async function ConsoleHomePage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const demo = await isDemoMode();

  if (demo) {
    return (
      <SearchWorkspace
        user={DEMO_USER}
        initialCategories={DEMO_CATEGORIES}
        initialLeads={DEMO_LEADS}
        initialUsage={DEMO_USAGE}
        templates={buildTemplates([], { senderName: 'Tim Anda', company: 'Perusahaan Anda' })}
        demo
      />
    );
  }

  const user = await getSessionUser();
  if (!user) redirect('/console/login');

  const [categories, leads, usage, sender] = await Promise.all([
    listCategoriesFor(user),
    listLeads(user, { limit: 200 }),
    getUsageSnapshot(user.id, user.role),
    getUserSettings(user.id),
  ]);

  return (
    <SearchWorkspace
      user={user}
      initialCategories={categories}
      initialLeads={leads}
      initialUsage={usage}
      templates={buildTemplates(categories, sender)}
      denied={(await searchParams).denied === '1'}
    />
  );
}
