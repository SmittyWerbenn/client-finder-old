'use client';

import { demoApiRequest, isDemoModeClient } from './demo-api';

export type ApiEnvelope<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; details?: unknown } };

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(input: string, init?: RequestInit): Promise<T> {
  if (isDemoModeClient()) {
    // Demo: simulasi latensi pencarian (500–1000ms) supaya UX terasa seperti
    // query sungguhan, tanpa satu pun request ke Google Places API.
    if (input.includes('/api/search')) {
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'POST') await new Promise((resolve) => setTimeout(resolve, 700));
    }
    const { status, payload } = demoApiRequest(input, init);
    if (status >= 400 || !payload.ok) {
      const error = payload.ok ? null : payload.error;
      throw new ApiClientError(
        status,
        error?.code ?? 'UNKNOWN',
        error?.message ?? 'Permintaan gagal.',
        error?.details,
      );
    }
    return payload.data as T;
  }

  const response = await fetch(input, {
    cache: 'no-store',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!payload) {
    throw new ApiClientError(
        response.status,
        'INVALID_RESPONSE',
        `Server membalas tidak valid (HTTP ${response.status}). Coba lagi sebentar.`,
      );
  }
  if (!response.ok || !payload.ok) {
    const error = payload.ok ? null : payload.error;
    throw new ApiClientError(
      response.status,
      error?.code ?? 'UNKNOWN',
      error?.message ?? 'Permintaan gagal.',
      error?.details,
    );
  }
  return payload.data;
}
