import { z } from 'zod';
import { requireRole } from '@/lib/auth';
import { apiOk, runApi } from '@/lib/http';
import { badRequest } from '@/lib/errors';
import { createDevice, gatewayHealth, listDevices, validDeviceId } from '@/lib/wa-gateway';

export const dynamic = 'force-dynamic';

export async function GET() {
  return runApi(async () => {
    await requireRole('SUPERADMIN');
    const [devices, health] = await Promise.all([listDevices(), gatewayHealth()]);
    return apiOk({ devices, gateway: health });
  });
}

export async function POST(request: Request) {
  return runApi(async () => {
    await requireRole('SUPERADMIN');
    const body = z.object({ id: z.string() }).safeParse(await request.json().catch(() => null));
    if (!body.success || !validDeviceId(body.data.id)) {
      throw badRequest('ID device 2–40 karakter: huruf, angka, - atau _.');
    }
    await createDevice(body.data.id);
    return apiOk({ id: body.data.id });
  });
}
