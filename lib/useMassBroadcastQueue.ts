'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Lead } from './types';
import { apiFetch } from './client-api';
import { normalizeWaPhone, renderTemplate, templateContextFor, type WaTemplate } from './outreach';

export type BroadcastPhase = 'idle' | 'running' | 'paused' | 'done' | 'stopped';

export type BroadcastSnapshot = {
  phase: BroadcastPhase;
  total: number;
  sent: number;
  failed: number;
  lastError: string | null;
  currentName: string | null;
  nextIn: number;
  elapsed: number;
};

export type BroadcastStartInput = {
  leads: Lead[];
  /** Memilih template untuk tiap lead (mis. template kategori masing-masing). */
  pick: (lead: Lead) => WaTemplate | undefined;
  /** Jeda antar pesan (detik); min = max untuk jeda tetap. */
  delayMinSec: number;
  delayMaxSec: number;
  city: string;
};

type QueueItem = { lead: Lead };

const INITIAL: BroadcastSnapshot = {
  phase: 'idle',
  total: 0,
  sent: 0,
  failed: 0,
  lastError: null,
  currentName: null,
  nextIn: 0,
  elapsed: 0,
};

/**
 * Antrean broadcast WhatsApp di sisi client.
 *
 * Mengirim pesan langsung lewat API gateway WhatsApp (/api/whatsapp/send),
 * satu per kontak dengan jeda di antara pengiriman, memperbarui progress, dan
 * menyediakan pause / resume / stop. Pesan di-render ulang per penerima
 * sehingga spintax menghasilkan variasi teks yang unik. Kegagalan per nomor
 * dihitung di `failed` dan tidak menghentikan antrean.
 */
export function useMassBroadcastQueue(handlers: { onSent?: (lead: Lead) => void } = {}) {
  const [snapshot, setSnapshot] = useState<BroadcastSnapshot>(INITIAL);

  const onSentRef = useRef(handlers.onSent);
  onSentRef.current = handlers.onSent;
  const pickRef = useRef<BroadcastStartInput['pick'] | null>(null);
  const cityRef = useRef('');

  const queueRef = useRef<QueueItem[]>([]);
  const indexRef = useRef(0);
  const delayMinRef = useRef(5);
  const delayMaxRef = useRef(15);
  const nextDelayRef = useRef(5);
  const timerRef = useRef<number | null>(null);
  const tickerRef = useRef<number | null>(null);
  const deadlineRef = useRef(0);
  const startedAtRef = useRef(0);
  const pausedTotalRef = useRef(0);
  const pauseStartRef = useRef(0);
  const phaseRef = useRef<BroadcastPhase>('idle');
  const sentRef = useRef(0);
  const failedRef = useRef(0);

  function clearTimers() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (tickerRef.current !== null) {
      window.clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
  }

  function elapsedNow() {
    if (!startedAtRef.current) return 0;
    const paused = pausedTotalRef.current + (pauseStartRef.current ? Date.now() - pauseStartRef.current : 0);
    return Math.max(0, Date.now() - startedAtRef.current - paused);
  }

  function startTicker() {
    if (tickerRef.current !== null) return;
    tickerRef.current = window.setInterval(() => {
      const nextIn = deadlineRef.current > Date.now() ? Math.ceil((deadlineRef.current - Date.now()) / 1000) : 0;
      setSnapshot((prev) => ({ ...prev, elapsed: elapsedNow(), nextIn: prev.phase === 'running' ? nextIn : 0 }));
    }, 500);
  }

  function finish(phase: 'done' | 'stopped') {
    clearTimers();
    deadlineRef.current = 0;
    phaseRef.current = phase;
    setSnapshot((prev) => ({ ...prev, phase, nextIn: 0, elapsed: elapsedNow() }));
  }

  /** Jeda acak (min–max detik) (dapat dikonfigurasi) per pengiriman. */
  function randomDelay(): number {
    const min = Math.max(1, delayMinRef.current);
    const max = Math.max(min, delayMaxRef.current);
    return min + Math.random() * (max - min);
  }

  function schedule() {
    nextDelayRef.current = randomDelay();
    const ms = Math.round(nextDelayRef.current * 1000);
    deadlineRef.current = Date.now() + ms;
    setSnapshot((prev) => ({ ...prev, nextIn: Math.ceil(nextDelayRef.current) }));
    timerRef.current = window.setTimeout(sendNext, ms);
  }

  async function sendNext() {
    timerRef.current = null;
    if (phaseRef.current !== 'running') return;

    const item = queueRef.current[indexRef.current];
    if (!item) {
      finish('done');
      return;
    }

    const template = pickRef.current?.(item.lead);
    const phone = normalizeWaPhone(item.lead.whatsapp ?? item.lead.phoneRaw);
    let ok = false;
    let error: string | null = null;
    if (!template || !phone) {
      error = 'Template atau nomor tidak tersedia.';
    } else {
      const message = renderTemplate(template.body, templateContextFor(item.lead, cityRef.current || item.lead.city || ''));
      try {
        await apiFetch('/api/whatsapp/send', { method: 'POST', body: JSON.stringify({ phone, message }) });
        ok = true;
      } catch (e) {
        error = e instanceof Error ? e.message : 'Gagal mengirim.';
      }
    }

    // Dihentikan saat request berjalan: hasil tetap dicatat, tapi tidak lanjut.
    if ((phaseRef.current as BroadcastPhase) === 'idle') return;

    indexRef.current += 1;
    if (ok) {
      sentRef.current += 1;
      onSentRef.current?.(item.lead);
    } else {
      failedRef.current += 1;
    }

    const isLast = indexRef.current >= queueRef.current.length;
    setSnapshot((prev) => ({
      ...prev,
      sent: sentRef.current,
      failed: failedRef.current,
      lastError: error ?? prev.lastError,
      currentName: item.lead.name,
      nextIn: isLast ? 0 : Math.ceil(nextDelayRef.current),
    }));

    // Kena pembatasan anti-spam WhatsApp: lanjut mengirim hanya memperparah, jadi hentikan antrean.
    if (!ok && error && /463|anti-spam/i.test(error)) {
      finish('stopped');
      return;
    }

    if ((phaseRef.current as BroadcastPhase) === 'stopped') return;
    if (isLast) finish('done');
    else if ((phaseRef.current as BroadcastPhase) === 'running') schedule();
  }

  const start = useCallback(({ leads, pick, delayMinSec, delayMaxSec, city }: BroadcastStartInput) => {
    clearTimers();

    const queue: QueueItem[] = [];
    for (const lead of leads) {
      if (!normalizeWaPhone(lead.whatsapp ?? lead.phoneRaw)) continue;
      queue.push({ lead });
    }
    if (queue.length === 0) return false;

    pickRef.current = pick;
    cityRef.current = city;
    queueRef.current = queue;
    indexRef.current = 0;
    sentRef.current = 0;
    failedRef.current = 0;
    delayMinRef.current = Math.max(1, Math.min(delayMinSec, delayMaxSec));
    delayMaxRef.current = Math.max(delayMinRef.current, delayMaxSec);
    nextDelayRef.current = randomDelay();
    startedAtRef.current = Date.now();
    pausedTotalRef.current = 0;
    pauseStartRef.current = 0;
    phaseRef.current = 'running';

    setSnapshot({
      phase: 'running',
      total: queue.length,
      sent: 0,
      failed: 0,
      lastError: null,
      currentName: null,
      nextIn: 0,
      elapsed: 0,
    });
    startTicker();
    sendNext();
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pause = useCallback(() => {
    if (phaseRef.current !== 'running') return;
    clearTimers();
    pauseStartRef.current = Date.now();
    phaseRef.current = 'paused';
    setSnapshot((prev) => ({ ...prev, phase: 'paused', nextIn: 0, elapsed: elapsedNow() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resume = useCallback(() => {
    if (phaseRef.current !== 'paused') return;
    if (pauseStartRef.current) {
      pausedTotalRef.current += Date.now() - pauseStartRef.current;
      pauseStartRef.current = 0;
    }
    phaseRef.current = 'running';
    setSnapshot((prev) => ({ ...prev, phase: 'running', elapsed: elapsedNow() }));
    startTicker();
    schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stop = useCallback(() => {
    if (phaseRef.current !== 'running' && phaseRef.current !== 'paused') return;
    finish('stopped');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = useCallback(() => {
    clearTimers();
    queueRef.current = [];
    indexRef.current = 0;
    sentRef.current = 0;
    failedRef.current = 0;
    startedAtRef.current = 0;
    pausedTotalRef.current = 0;
    pauseStartRef.current = 0;
    deadlineRef.current = 0;
    phaseRef.current = 'idle';
    setSnapshot(INITIAL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => clearTimers, []);

  return { snapshot, start, pause, resume, stop, reset };
}
