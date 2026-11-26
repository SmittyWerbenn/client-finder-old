import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { apiOk, runApi } from '@/lib/http';
import { connectedDevice, sendText } from '@/lib/wa-gateway';

export const dynamic = 'force-dynamic';

const sendSchema = z.object({
  phone: z.string().trim().regex(/^\d{8,16}$/, 'Nomor WhatsApp tidak valid.'),
  message: z.string().trim().min(1).max(4000),
});

/** Status: apakah ada device WhatsApp yang siap mengirim. */
export async function GET() {
  return runApi(async () => {
    await requireUser();
    const device = await connectedDevice();
    return apiOk({ connected: Boolean(device), device: device ? { id: device.id, jid: device.jid } : null });
  });
}

export async function POST(req: Request) {
  return runApi(async () => {
    await requireUser();
    const input = sendSchema.parse(await req.json());
    await sendText(input.phone, input.message);
    return apiOk({ sent: true });
  });
}
