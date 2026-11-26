import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { apiOk, runApi } from '@/lib/http';
import { getUserSettings, saveUserSettings } from '@/lib/repositories/settings';

export const dynamic = 'force-dynamic';

const settingsSchema = z.object({
  senderName: z.string().trim().max(80),
  company: z.string().trim().max(120),
});

export async function GET() {
  return runApi(async () => {
    const user = await requireUser();
    return apiOk({ settings: await getUserSettings(user.id) });
  });
}

export async function PUT(req: Request) {
  return runApi(async () => {
    const user = await requireUser();
    const input = settingsSchema.parse(await req.json());
    return apiOk({ settings: await saveUserSettings(user.id, input) });
  });
}
