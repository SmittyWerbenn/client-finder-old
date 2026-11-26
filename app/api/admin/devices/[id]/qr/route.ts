import { requireRole } from '@/lib/auth';
import { apiOk, runApi } from '@/lib/http';
import { badRequest } from '@/lib/errors';
import { getLoginQr, validDeviceId } from '@/lib/wa-gateway';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return runApi(async () => {
    await requireRole('SUPERADMIN');
    const { id } = await ctx.params;
    if (!validDeviceId(id)) throw badRequest('ID device tidak valid.');
    return apiOk(await getLoginQr(id));
  });
}
