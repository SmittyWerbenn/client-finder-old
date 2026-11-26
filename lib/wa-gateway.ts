import 'server-only';
import { HttpError } from './errors';

export type WaDevice = {
  id: string;
  displayName: string;
  state: string;
  jid: string;
  createdAt: string;
};

function config() {
  const base = (process.env.WA_GATEWAY_URL || 'https://wa-gateway.rextop.id').replace(/\/+$/, '');
  const user = process.env.WA_GATEWAY_USER || '';
  const pass = process.env.WA_GATEWAY_PASSWORD || '';
  if (!user || !pass) {
    throw new HttpError(503, 'WA_GATEWAY_NOT_CONFIGURED', 'WA_GATEWAY_USER / WA_GATEWAY_PASSWORD belum diisi di server.');
  }
  return { base, auth: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64') };
}

async function gw(path: string, init?: RequestInit): Promise<Response> {
  const { base, auth } = config();
  try {
    return await fetch(base + path, {
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
      ...init,
      headers: {
        Authorization: auth,
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new HttpError(502, 'WA_GATEWAY_UNREACHABLE', 'Tidak dapat terhubung ke wa-gateway.');
  }
}

async function gwJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await gw(path, init);
  const body = (await res.json().catch(() => null)) as { message?: string; results?: T } | null;
  if (!res.ok) {
    throw new HttpError(res.status === 404 ? 404 : 502, 'WA_GATEWAY_ERROR', body?.message || `Gateway error ${res.status}`);
  }
  return (body?.results ?? (undefined as unknown)) as T;
}

type Raw = { id: string; display_name?: string; state?: string; jid?: string; created_at?: string };
const map = (d: Raw): WaDevice => ({
  id: d.id,
  displayName: d.display_name ?? '',
  state: d.state ?? 'unknown',
  jid: d.jid ?? '',
  createdAt: d.created_at ?? '',
});

export function validDeviceId(id: string) {
  return /^[a-zA-Z0-9_-]{2,40}$/.test(id);
}

export async function listDevices(): Promise<WaDevice[]> {
  const r = await gwJson<Raw[]>('/devices');
  return (r ?? []).map(map);
}

export async function createDevice(id: string) {
  await gwJson('/devices', { method: 'POST', body: JSON.stringify({ device_id: id }) });
}

export async function deleteDevice(id: string) {
  await gwJson(`/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function logoutDevice(id: string) {
  await gwJson(`/devices/${encodeURIComponent(id)}/logout`, { method: 'POST' });
}

export async function reconnectDevice(id: string) {
  await gwJson(`/devices/${encodeURIComponent(id)}/reconnect`, { method: 'POST' });
}

/** Ambil QR login sebagai data URL (gambar diambil server-side). */
export async function getLoginQr(id: string): Promise<{ qr: string; duration: number }> {
  const r = await gwJson<{ qr_link: string; qr_duration: number }>(`/devices/${encodeURIComponent(id)}/login`);
  const path = new URL(r.qr_link).pathname;
  const img = await gw(path);
  if (!img.ok) throw new HttpError(502, 'WA_GATEWAY_ERROR', 'Gagal mengambil gambar QR.');
  const buf = Buffer.from(await img.arrayBuffer());
  return { qr: `data:image/png;base64,${buf.toString('base64')}`, duration: r.qr_duration ?? 30 };
}

export async function gatewayHealth(): Promise<{ ok: boolean; url: string }> {
  const { base } = config();
  try {
    const res = await gw('/devices');
    return { ok: res.ok, url: base };
  } catch {
    return { ok: false, url: base };
  }
}

/** Device pertama yang sudah login (dipakai untuk broadcast). */
export async function connectedDevice(): Promise<WaDevice | null> {
  return (await listDevices()).find((d) => d.state === 'logged_in') ?? null;
}

/** Kirim pesan teks lewat GoWA memakai device yang sedang login. */
export async function sendText(phone: string, message: string): Promise<void> {
  const device = await connectedDevice();
  if (!device) {
    throw new HttpError(409, 'WA_NO_DEVICE', 'Belum ada device WhatsApp yang login. Scan QR dulu di menu Pengaturan.');
  }
  const res = await gw('/send/message', {
    method: 'POST',
    headers: { 'X-Device-Id': device.id },
    body: JSON.stringify({ phone, message }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    const raw = body?.message || `Gateway error ${res.status}`;
    // Status 4xx (bukan 5xx) supaya proxy di depan tidak mengganti body JSON dengan halaman HTML error.
    if (/463|timelock|reach-out/i.test(raw)) {
      throw new HttpError(
        422,
        'WA_REACH_OUT_LIMIT',
        'WhatsApp membatasi pengiriman ke nomor baru (error 463, anti-spam). Nomor pengirim mungkin baru/jarang aktif. Kirim manual dari HP sekali, kurangi frekuensi, lalu coba lagi nanti.',
      );
    }
    throw new HttpError(422, 'WA_SEND_FAILED', raw.length > 300 ? `${raw.slice(0, 300)}…` : raw);
  }
}
