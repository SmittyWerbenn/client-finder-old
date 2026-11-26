'use client';

import Link from 'next/link';
import { useState } from 'react';
import { apiFetch } from '@/lib/client-api';

type Settings = { senderName: string; company: string };

export default function SettingsPanel({ initial, canManageDevices }: { initial: Settings; canManageDevices: boolean }) {
  const [form, setForm] = useState<Settings>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify(form) });
      setNotice('Pengaturan disimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dash">
      <div className="page-head">
        <div>
          <h1>Pengaturan</h1>
          <p className="muted">Data pengirim untuk template WhatsApp.</p>
        </div>
      </div>

      {error ? <div className="alert alert-error">{error}</div> : null}
      {notice ? <div className="alert alert-info">{notice}</div> : null}

      <div className="card">
        <form onSubmit={save} style={{ display: 'grid', gap: 16, padding: 4, maxWidth: 520 }}>
          <label style={{ display: 'grid', gap: 6 }}>
            <span>Nama Anda</span>
            <input
              className="input"
              value={form.senderName}
              maxLength={80}
              placeholder="mis. Budi"
              onChange={(e) => setForm({ ...form, senderName: e.target.value })}
            />
            <span className="muted">Mengisi placeholder {'{{sender_name}}'} di template.</span>
          </label>
          <label style={{ display: 'grid', gap: 6 }}>
            <span>Dari perusahaan</span>
            <input
              className="input"
              value={form.company}
              maxLength={120}
              placeholder="mis. PT Maju Jaya"
              onChange={(e) => setForm({ ...form, company: e.target.value })}
            />
            <span className="muted">Mengisi placeholder {'{{company}}'} di template.</span>
          </label>
          <div>
            <button className="btn btn-primary" disabled={busy}>
              Simpan
            </button>
          </div>
        </form>
      </div>

      {canManageDevices ? (
        <div className="card">
          <div style={{ display: 'flex', gap: 16, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', padding: 4 }}>
            <div>
              <strong>Pengaturan Device</strong>
              <p className="muted">Scan QR, ganti nomor, dan kelola device WhatsApp.</p>
            </div>
            <Link className="btn btn-ghost" href="/console/devices">
              Buka Pengaturan Device
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
