import { redirect } from 'next/navigation';
import LeadsManager from '@/components/LeadsManager';
import { getSessionUser, isAdmin } from '@/lib/auth';
import { DEMO_LEADS, DEMO_USER, demoLeadCounts, demoLeadFacets } from '@/lib/demo-data';
import { isDemoMode } from '@/lib/demo-mode';
import { buildTemplates } from '@/lib/outreach';
import { listCategoriesFor } from '@/lib/repositories/categories';
import { countLeadsByStatus, listLeadCategories, listLeads } from '@/lib/repositories/leads';
import { getUserSettings } from '@/lib/repositories/settings';

export const dynamic = 'force-dynamic';

export default async function LeadsPage() {
  if (await isDemoMode()) {
    return (
      <LeadsManager
        initialLeads={DEMO_LEADS}
        initialCounts={demoLeadCounts()}
        initialCategories={demoLeadFacets()}
        templates={buildTemplates([], { senderName: 'Tim Anda', company: 'Perusahaan Anda' })}
        user={DEMO_USER}
        demo
      />
    );
  }

  const user = await getSessionUser();
  if (!user) redirect('/console/login');
  if (!isAdmin(user.role)) redirect('/console?denied=1');

  const [leads, counts, categories, templateCategories, sender] = await Promise.all([
    listLeads(user, { limit: 500 }),
    countLeadsByStatus(user),
    listLeadCategories(user),
    listCategoriesFor(user),
    getUserSettings(user.id),
  ]);
  return (
    <LeadsManager
      initialLeads={leads}
      initialCounts={counts}
      initialCategories={categories}
      templates={buildTemplates(templateCategories, sender)}
      user={user}
    />
  );
}
