'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/lib/client-api';
import type { Lead, LeadStatus } from '@/lib/types';
import { normalizeWaPhone, renderTemplate, templateContextFor, templateForLead, type WaTemplate } from '@/lib/outreach';
import { useMassBroadcastQueue } from '@/lib/useMassBroadcastQueue';

const AUTO = '__auto__';
const DELAY_MIN_SEC = 10;
const DELAY_MAX_SEC = 20;
const DELAY_SEC = (DELAY_MIN_SEC + DELAY_MAX_SEC) / 2;
const DELAY_LABEL = `${DELAY_MIN_SEC}–${DELAY_MAX_SEC}`;

function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest} dtk`;
  if (rest === 0) return `${minutes} mnt`;
  return `${minutes} mnt ${rest} dtk`;
}

export default function BroadcastModal({
  rows,
  city,
  templates,
  onStatusChange,
  onClose,
  notify,
}: {
  rows: Lead[];
  city: string;
  templates: WaTemplate[];
  onStatusChange: (id: string, status: LeadStatus, silent?: boolean) => void;
  onClose: () => void;
  notify: (message: string, isError?: boolean) => void;
}) {
  const [templateId, setTemplateId] = useState(AUTO);
  const [preset, setPreset] = useState('all');
  const [device, setDevice] = useState<'checking' | 'ok' | 'none'>('checking');

  useEffect(() => {
    let off = false;
    apiFetch<{ connected: boolean }>('/api/whatsapp/send')
      .then((r) => !off && setDevice(r.connected ? 'ok' : 'none'))
      .catch(() => !off && setDevice('none'));
    return () => {
      off = true;
    };
  }, []);

  const { snapshot, start, pause, resume, stop, reset } = useMassBroadcastQueue({
    onSent: (lead) => onStatusChange(lead.id, 'Contacted', true),
  });

  const presets = useMemo(() => {
    const groups = new Set<string>();
    for (const item of templates) if (item.category) groups.add(item.category);
    return [...groups];
  }, [templates]);

  const visibleTemplates = useMemo(
    () => (preset === 'all' ? templates : templates.filter((item) => item.category === preset)),
    [templates, preset],
  );

  const recipients = useMemo(
    () => rows.filter((lead) => normalizeWaPhone(lead.whatsapp ?? lead.phoneRaw)),
    [rows],
  );
  const skipped = rows.length - recipients.length;
  const alreadyContacted = useMemo(
    () => recipients.filter((lead) => lead.status === 'Contacted').length,
    [recipients],
  );

  const auto = templateId === AUTO;
  const manual = auto ? null : (visibleTemplates.find((item) => item.id === templateId) ?? visibleTemplates[0] ?? templates[0] ?? null);
  const pick = (lead: Lead) => (manual ? manual : templateForLead(lead, templates));
  const template = recipients[0] ? pick(recipients[0]) ?? null : manual;
  const busy = snapshot.phase === 'running' || snapshot.phase === 'paused';
  const finished = snapshot.phase === 'done' || snapshot.phase === 'stopped';
  const percent = snapshot.total > 0 ? Math.min(100, Math.round(((snapshot.sent + snapshot.failed) / snapshot.total) * 100)) : 0;
  const estimate = formatDuration(recipients.length * DELAY_SEC);

  const preview = useMemo(() => {
    if (!template || recipients.length === 0) return '';
    return renderTemplate(template.body, templateContextFor(recipients[0], city || recipients[0].city || ''));
  }, [template, recipients, city]);

  const phaseMessage =
    snapshot.phase === 'running'
      ? `Mengirim pesan ${Math.min(snapshot.sent + snapshot.failed + 1, snapshot.total)} dari ${snapshot.total}...`
      : snapshot.phase === 'paused'
        ? `Dijeda — ${snapshot.sent} terkirim, ${snapshot.failed} gagal dari ${snapshot.total}`
        : snapshot.phase === 'done'
          ? `Selesai — ${snapshot.sent} dari ${snapshot.total} pesan terkirim`
          : `Dihentikan — ${snapshot.sent} dari ${snapshot.total} pesan terkirim`;

  function requestClose() {
    if (busy) {
      notify('Hentikan broadcast dulu sebelum menutup jendela ini.', true);
      return;
    }
    reset();
    onClose();
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (busy) return;
      reset();
      onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose, reset]);

  useEffect(() => {
    if (snapshot.phase === 'done') {
      notify(`Broadcast selesai: ${snapshot.sent}/${snapshot.total} pesan terkirim${snapshot.failed ? `, ${snapshot.failed} gagal` : ''}.`);
    } else if (snapshot.phase === 'stopped') {
      notify(`Broadcast dihentikan di ${snapshot.sent}/${snapshot.total}.`, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.phase]);

  function handleStart() {
    if (!template) {
      notify('Belum ada template pesan untuk dipakai.', true);
      return;
    }
    const ok = start({ leads: recipients, pick, delayMinSec: DELAY_MIN_SEC, delayMaxSec: DELAY_MAX_SEC, city });
    if (!ok) notify('Tidak ada nomor WhatsApp valid di tabel ini.', true);
  }

  return (
    <div
      className="modal-backdrop broadcast-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div className="modal modal-broadcast" role="dialog" aria-modal="true" aria-label="Broadcast WhatsApp massal">
        <div className="modal-head">
          <div>
            <h2>Broadcast WhatsApp</h2>
            <p>
              Kirim pesan ke {recipients.length} kontak · jeda acak {DELAY_LABEL} dtk per pesan
            </p>
          </div>
          <button type="button" className="modal-close" onClick={requestClose} aria-label="Tutup">
            ×
          </button>
        </div>

        <div className="modal-body">
          {snapshot.phase === 'idle' ? (
            <>
              <div className="broadcast-summary">
                <div>
                  <strong>{recipients.length} kontak siap dibroadcast</strong>
                  <span>
                    {skipped} prospek dilewati karena tanpa nomor valid
                    {alreadyContacted > 0 ? ` · ${alreadyContacted} sudah pernah Contacted` : ''}
                  </span>
                </div>
                <span className="broadcast-badge">Batch {recipients.length}</span>
              </div>

              {presets.length > 0 ? (
                <label className="field">
                  <span>Preset kategori pesan</span>
                  <select
                    className="select"
                    value={preset}
                    onChange={(event) => {
                      const next = event.target.value;
                      setPreset(next);
                      const first = templates.find((item) => next !== 'all' && item.category === next);
                      setTemplateId(first ? first.id : AUTO);
                    }}
                  >
                    <option value="all">Semua preset</option>
                    {presets.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <label className="field">
                <span>Template pesan</span>
                <select className="select" value={auto ? AUTO : (manual?.id ?? '')} onChange={(event) => setTemplateId(event.target.value)}>
                  <option value={AUTO}>Otomatis — sesuai template kategori tiap prospek</option>
                  {visibleTemplates.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>

              {preview ? (
                <div className="broadcast-preview">
                  <span className="broadcast-preview-label">Preview untuk {recipients[0].name}</span>
                  <p>{preview}</p>
                </div>
              ) : null}

              <div className="broadcast-estimate">
                <span>Estimasi waktu</span>
                <strong>± {estimate}</strong>
                <small>
                  {recipients.length} pesan · jeda acak {DELAY_LABEL} dtk per pesan
                </small>
              </div>

              {device === 'none' ? (
                <div className="broadcast-warn">
                  <b>⚠ Belum ada device WhatsApp yang login.</b>
                  <span>Scan QR dulu di menu Pengaturan sebelum memulai broadcast.</span>
                </div>
              ) : null}

              <p className="broadcast-hint">
                <b>Dikirim otomatis:</b> pesan langsung dikirim lewat device WhatsApp yang terhubung, tanpa membuka
                tab wa.me, dengan jeda acak {DELAY_LABEL} detik antar pesan (agar tidak terdeteksi spam). Teks spintax diacak per nomor. Jangan tutup tab
                ClientFinder selama broadcast berjalan.
              </p>
            </>
          ) : (
            <>
              <div className="broadcast-live" aria-live="polite">
                <div className="broadcast-live-head">
                  <span className={`broadcast-state st-${snapshot.phase}`}>
                    {snapshot.phase === 'running'
                      ? 'Berjalan'
                      : snapshot.phase === 'paused'
                        ? 'Dijeda'
                        : snapshot.phase === 'done'
                          ? 'Selesai'
                          : 'Dihentikan'}
                  </span>
                  <b>{phaseMessage}</b>
                </div>

                <div className="broadcast-progress">
                  <div
                    className="progress-track"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percent}
                    aria-label="Progress broadcast"
                  >
                    <div className="progress-fill" style={{ width: `${percent}%` }} />
                  </div>
                  <div className="progress-meta">
                    <span>
                      <b>{percent}%</b> selesai
                    </span>
                    <span>{formatDuration(snapshot.elapsed)} berjalan</span>
                  </div>
                </div>

                <div className="broadcast-stats">
                  <div>
                    <span>Terkirim</span>
                    <strong>{snapshot.sent}</strong>
                  </div>
                  <div>
                    <span>Gagal</span>
                    <strong>{snapshot.failed}</strong>
                  </div>
                  <div>
                    <span>Sisa</span>
                    <strong>{Math.max(0, snapshot.total - snapshot.sent - snapshot.failed)}</strong>
                  </div>
                  <div>
                    <span>Total</span>
                    <strong>{snapshot.total}</strong>
                  </div>
                </div>

                {snapshot.phase === 'running' ? (
                  <p className="broadcast-next">
                    {snapshot.sent === 0
                      ? 'Mengirim pesan pertama...'
                      : snapshot.nextIn > 0
                        ? `Pesan berikutnya dalam ~${snapshot.nextIn} dtk`
                        : 'Mengirim pesan berikutnya...'}
                  </p>
                ) : null}

                {snapshot.currentName ? (
                  <p className="broadcast-current">
                    Terakhir dikirim: <b>{snapshot.currentName}</b>
                  </p>
                ) : null}

                {snapshot.failed > 0 ? (
                  <div className="broadcast-warn">
                    <b>⚠ {snapshot.failed} pesan gagal dikirim.</b>
                    {snapshot.lastError ? <span>Error terakhir: {snapshot.lastError}</span> : null}
                  </div>
                ) : null}

                {finished ? (
                  <div className="broadcast-done">
                    <b>
                      {snapshot.phase === 'done' ? 'Broadcast selesai.' : 'Broadcast dihentikan.'}
                    </b>
                    <span>
                      {snapshot.sent} pesan terkirim, {snapshot.failed} gagal. Prospek yang terkirim
                      otomatis menjadi Contacted.
                    </span>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>

        <div className="modal-foot broadcast-foot">
          {snapshot.phase === 'idle' ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={requestClose}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleStart}
                disabled={recipients.length === 0 || !template || device !== 'ok'}
              >
                Mulai Broadcast
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-ghost" onClick={stop} disabled={!busy}>
                Stop Broadcast
              </button>
              {snapshot.phase === 'running' ? (
                <button type="button" className="btn btn-navy" onClick={pause}>
                  Pause
                </button>
              ) : null}
              {snapshot.phase === 'paused' ? (
                <button type="button" className="btn btn-primary" onClick={resume}>
                  Lanjutkan
                </button>
              ) : null}
              {finished ? (
                <>
                  <button type="button" className="btn btn-ghost" onClick={reset}>
                    Ulangi
                  </button>
                  <button type="button" className="btn btn-primary" onClick={requestClose}>
                    Tutup
                  </button>
                </>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
