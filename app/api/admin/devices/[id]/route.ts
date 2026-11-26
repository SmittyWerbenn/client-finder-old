import { requireRole } from '@/lib/auth';
import { apiOk, runApi } from '@/lib/http';
import { badRequest } from '@/lib/errors';
import { deleteDevice, logoutDevice, reconnectDevice, validDeviceId } from '@/lib/wa-gateway';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function deviceId(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!validDeviceId(id)) throw badRequest('ID device tidak valid.');
  return id;
}

export async function DELETE(_req: Request, ctx: Ctx) {
  return runApi(async () => {
    await requireRole('SUPERADMIN');
    await deleteDevice(await deviceId(ctx));
    return apiOk({ deleted: true });
  });
}

// POST ?action=logout | reconnect
export async function POST(req: Request, ctx: Ctx) {
  return runApi(async () => {
    await requireRole('SUPERADMIN');
    const id = await deviceId(ctx);
    const action = new URL(req.url).searchParams.get('action');
    if (action === 'logout') await logoutDevice(id);
    else if (action === 'reconnect') await reconnectDevice(id);
    else throw badRequest('Aksi tidak dikenal.');
    return apiOk({ done: action });
  });
}
