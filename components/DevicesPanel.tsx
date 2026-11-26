'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/client-api';

type Device = { id: string; displayName: string; state: string; jid: string; createdAt: string };
type Listing = { devices: Device[]; gateway: { ok: boolean; url: string } };

const isLoggedIn = (d: Device) => d.state === 'logged_in';

export default function DevicesPanel({ embedded = false }: { embedded?: boolean }) {
  const [data, setData] = useState<Listing | null>(null);
  const [newId, setNewId] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [qrFor, setQrFor] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const qrTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await apiFetch<Listing>('/api/admin/devices'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat device.');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // QR: refresh tiap ~25 detik; status device dipoll tiap 3 detik, tutup saat tersambung.
  useEffect(() => {
    if (!qrFor) return;
    let stop = false;
    async function loadQr() {
      try {
        const r = await apiFetch<{ qr: string; duration: number }>(`/api/admin/devices/${qrFor}/qr`);
        if (stop) return;
        setQr(r.qr);
        qrTimer.current = setTimeout(loadQr, Math.max(10, r.duration - 5) * 1000);
      } catch (e) {
        if (!stop) setError(e instanceof Error ? e.message : 'Gagal memuat QR.');
      }
    }
    void loadQr();
    const poll = setInterval(async () => {
      try {
        const l = await apiFetch<Listing>('/api/admin/devices');
        if (stop) return;
        setData(l);
        if (l.devices.some((d) => d.id === qrFor && isLoggedIn(d))) {
          setNotice(`Device "${qrFor}" berhasil terhubung.`);
          setQrFor(null);
          setQr(null);
        }
      } catch {}
    }, 3000);
    return () => {
      stop = true;
      clearInterval(poll);
      if (qrTimer.current) clearTimeout(qrTimer.current);
    };
  }, [qrFor]);

  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(ok);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Permintaan gagal.');
    } finally {
      setBusy(null);
    }
  }

  const post = (id: string, action: string) =>
    apiFetch(`/api/admin/devices/${id}?action=${action}`, { method: 'POST' });

  return (
    <div className={embedded ? 'devices-section' : 'dash'} style={embedded ? { display: 'grid', gap: 16 } : undefined}>
      <div className="page-head">
        <div>
          {embedded ? <h2>Device WhatsApp</h2> : <h1>Pengaturan Device</h1>}
          {data ? (
            <p className="muted">
              Status gateway:{' '}
              <span className={`status-badge ${data.gateway.ok ? 'is-positive' : 'is-negative'}`}>
                {data.gateway.ok ? 'Terhubung' : 'Tidak terhubung'}
              </span>
            </p>
          ) : null}
        </div>
      </div>

      {error ? <div className="alert alert-error">{error}</div> : null}
      {notice ? <div className="alert alert-info">{notice}</div> : null}

      <div className="card">
        <form
          className="device-add"
          style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', padding: 20 }}
          onSubmit={(e) => {
            e.preventDefault();
            const id = newId.trim();
            void run('add', async () => {
              await apiFetch('/api/admin/devices', { method: 'POST', body: JSON.stringify({ id }) });
              setNewId('');
              setQrFor(id);
            }, `Device "${id}" dibuat. Scan QR untuk menghubungkan.`);
          }}
        >
          <input
            className="input"
            style={{ flex: '1 1 260px', minWidth: 0 }}
            placeholder="ID device baru, mis. cs-toko"
            value={newId}
            onChange={(e) => setNewId(e.target.value)}
            pattern="[a-zA-Z0-9_\-]{2,40}"
            required
          />
          <button className="btn btn-primary" style={{ flex: '0 0 auto' }} disabled={busy === 'add'}>
            Tambah & Scan QR
          </button>
        </form>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="prospects">
            <thead>
              <tr>
                <th>Device</th>
                <th>Nomor</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data?.devices.map((d) => (
                <tr key={d.id}>
                  <td>
                    <div className="biz-name">{d.id}</div>
                    {d.displayName ? <span className="cell-sub">{d.displayName}</span> : null}
                  </td>
                  <td>{d.jid ? d.jid.split('@')[0].split(':')[0] : '—'}</td>
                  <td>
                    <span className={`status-badge ${isLoggedIn(d) ? 'is-positive' : 'is-negative'}`}>
                      {isLoggedIn(d) ? 'Login' : 'Belum login'}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      {isLoggedIn(d) ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          disabled={busy !== null}
                          onClick={() => {
                            if (confirm(`Logout WhatsApp pada device "${d.id}"? Anda harus scan ulang untuk mengganti nomor.`))
                              void run(`lo-${d.id}`, () => post(d.id, 'logout'), `Device "${d.id}" di-logout.`);
                          }}
                        >
                          Ganti nomor (logout)
                        </button>
                      ) : (
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => setQrFor(d.id)}>
                          Scan QR
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        disabled={busy !== null}
                        onClick={() => void run(`rc-${d.id}`, () => post(d.id, 'reconnect'), `Reconnect "${d.id}" dikirim.`)}
                      >
                        Reconnect
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={busy !== null}
                        onClick={() => {
                          if (confirm(`Hapus device "${d.id}" dari gateway? Layanan lain yang memakainya akan terputus.`))
                            void run(`del-${d.id}`, () => apiFetch(`/api/admin/devices/${d.id}`, { method: 'DELETE' }), `Device "${d.id}" dihapus.`);
                        }}
                      >
                        Hapus
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {data && data.devices.length === 0 ? (
                <tr>
                  <td colSpan={4}>Belum ada device.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {qrFor ? (
        <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && (setQrFor(null), setQr(null))}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Scan QR">
            <div className="modal-head">
              <h2>Scan QR — {qrFor}</h2>
              <button type="button" className="modal-close" aria-label="Tutup" onClick={() => (setQrFor(null), setQr(null))}>
                ×
              </button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center' }}>
              {qr ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qr} alt="QR WhatsApp" width={260} height={260} />
              ) : (
                <p>Memuat QR…</p>
              )}
              <p className="muted">
                Buka WhatsApp → Perangkat tertaut → Tautkan perangkat, lalu scan. QR diperbarui otomatis.
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
