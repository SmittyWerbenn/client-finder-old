'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client-api';
import DevicesPanel from './DevicesPanel';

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
          <p className="muted">Profil pengirim dan device WhatsApp.</p>
        </div>
      </div>

      {error ? <div className="alert alert-error">{error}</div> : null}
      {notice ? <div className="alert alert-info">{notice}</div> : null}

      <div className="card" style={{ maxWidth: 720 }}>
        <div className="card-head">
          <div>
            <h2>Profil pengirim</h2>
            <p className="sub">Dipakai untuk mengisi template chat WhatsApp ke calon klien.</p>
          </div>
        </div>
        <form onSubmit={save} className="card-pad">
          <div className="field-row">
            <label className="field">
              <span>Nama Anda</span>
              <input
                className="input"
                value={form.senderName}
                maxLength={80}
                placeholder="mis. Budi"
                onChange={(e) => setForm({ ...form, senderName: e.target.value })}
              />
              <small className="muted">
                Mengisi <code>{'{{sender_name}}'}</code>
              </small>
            </label>
            <label className="field">
              <span>Dari perusahaan</span>
              <input
                className="input"
                value={form.company}
                maxLength={120}
                placeholder="mis. PT Maju Jaya"
                onChange={(e) => setForm({ ...form, company: e.target.value })}
              />
              <small className="muted">
                Mengisi <code>{'{{company}}'}</code>
              </small>
            </label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 4 }}>
            <button className="btn btn-primary" disabled={busy}>
              {busy ? 'Menyimpan…' : 'Simpan'}
            </button>
          </div>
        </form>
      </div>

      {canManageDevices ? <DevicesPanel embedded /> : null}
    </div>
  );
}
