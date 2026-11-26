import templatesSeed from '@/data/templates.json';
import { normalizePhone } from './phone';
import type { LeadStatus, Prospect, WebsiteFilter } from './types';

/** Utilitas outreach: template WhatsApp, deep link wa.me, LinkedIn X-Ray. */

export type WaTemplate = {
  id: string;
  name: string;
  body: string;
  /** Kelompok preset di modal broadcast (mis. Gatekeeper). */
  category?: string;
  /** Kunci `sektor|sub-kategori` (huruf kecil) bila template berasal dari kategori. */
  match?: string;
};

export type ProspectFilters = {
  phoneOnly: boolean;
  minRating: number;
  minReviews: number;
  websiteFilter: WebsiteFilter;
  /** Pencarian teks bebas (nama bisnis, kota, alamat, kategori, nomor, pemilik). */
  text: string;
};

export const DEFAULT_FILTERS: ProspectFilters = {
  phoneOnly: false,
  minRating: 0,
  minReviews: 0,
  websiteFilter: 'all',
  text: '',
};

export const WEBSITE_FILTER_OPTIONS: { value: WebsiteFilter; label: string; short: string }[] = [
  {
    value: 'all',
    label: 'Semua Bisnis (Rekomendasi Kerja Sama, Supplier & Kemitraan)',
    short: 'Semua bisnis',
  },
  {
    value: 'no_website',
    label: 'Khusus Tanpa Website (Untuk Penawaran Jasa Pembuatan Web & IT)',
    short: 'Tanpa website',
  },
  {
    value: 'has_website',
    label: 'Khusus yang Sudah Memiliki Website',
    short: 'Sudah punya website',
  },
];

export function websiteFilterLabel(filter: WebsiteFilter): string {
  return WEBSITE_FILTER_OPTIONS.find((option) => option.value === filter)?.short ?? 'Semua bisnis';
}

/** Pitch angle netral untuk bisnis yang sudah online (partnership / suplai). */
export function partnershipPitch(subCategory: string, city: string): string {
  const scope = subCategory.toLowerCase();
  return `Peluang kemitraan & suplai untuk ${scope} di ${city}: tawarkan produk atau jasa pendukung, cross-promo, atau kerja sama operasional.`;
}

export const LEAD_STATUSES: { value: LeadStatus; label: string; hint: string }[] = [
  { value: 'New', label: 'New', hint: 'Baru masuk daftar prospek' },
  { value: 'Contacted', label: 'Contacted', hint: 'Sudah dikirim pesan WhatsApp' },
  { value: 'Interested', label: 'Interested', hint: 'Sudah membalas / minta penawaran' },
  { value: 'Closed', label: 'Closed', hint: 'Deal atau ditutup' },
];

export const DEFAULT_TEMPLATES = templatesSeed as WaTemplate[];

export type SenderInfo = { senderName: string; company: string };

/** Isi {{sender_name}} dan {{company}} (dari menu Pengaturan) pada body template. */
export function applySender(body: string, sender: SenderInfo): string {
  return body
    .replaceAll('{{sender_name}}', sender.senderName.trim() || '(nama Anda)')
    .replaceAll('{{company}}', sender.company.trim() || '(nama bisnis Anda)');
}

export function categoryMatchKey(sector: string, subCategory: string): string {
  return `${sector}|${subCategory}`.toLowerCase();
}

/** Template yang cocok untuk satu lead: kategori persis, lalu sektor yang sama, lalu template umum. */
export function templateForLead(lead: { sector: string; subCategory: string }, templates: WaTemplate[]): WaTemplate | undefined {
  const exact = categoryMatchKey(lead.sector, lead.subCategory);
  const sector = `${lead.sector}|`.toLowerCase();
  return (
    templates.find((item) => item.match === exact) ??
    templates.find((item) => item.match?.startsWith(sector)) ??
    templates.find((item) => !item.match) ??
    templates[0]
  );
}

/** Template bawaan + template per kategori, dengan nama pengirim & perusahaan sudah terisi. */
export function buildTemplates(
  categories: { id: string; sector: string; subCategory: string; waTemplate: string }[],
  sender: SenderInfo,
): WaTemplate[] {
  const fromCategories: WaTemplate[] = categories
    .filter((item) => item.waTemplate.trim())
    .map((item) => ({
      id: `cat-${item.id}`,
      name: `[Kategori] ${item.sector} – ${item.subCategory}`,
      category: 'Kategori',
      match: categoryMatchKey(item.sector, item.subCategory),
      body: applySender(item.waTemplate, sender),
    }));
  return [...fromCategories, ...DEFAULT_TEMPLATES.map((item) => ({ ...item, body: applySender(item.body, sender) }))];
}

export const CATALOG_URL = process.env.NEXT_PUBLIC_CATALOG_URL?.trim() || 'https://client-finder.frel.cloud/katalog';

export function normalizeWaPhone(phone: string | null | undefined): string | null {
  return normalizePhone(phone)?.wa ?? null;
}

export type TemplateContext = {
  businessName: string;
  city: string;
  pitchAngle: string;
  catalogUrl: string;
};

export function templateContextFor(lead: Prospect, city: string): TemplateContext {
  return {
    businessName: lead.name,
    city: city || lead.city || '',
    pitchAngle: lead.pitch,
    catalogUrl: CATALOG_URL,
  };
}

export function fillTemplate(body: string, ctx: TemplateContext): string {
  return body
    .replaceAll('{{business_name}}', ctx.businessName)
    .replaceAll('{{city}}', ctx.city)
    .replaceAll('{{pitch_angle}}', ctx.pitchAngle)
    .replaceAll('{{catalog_url}}', ctx.catalogUrl);
}

/**
 * Parser spintax `{Halo|Selamat Siang|Hai}` → satu varian acak.
 * Hanya grup yang punya pemisah `|` yang diproses, sehingga placeholder
 * `{{business_name}}` tidak ikut terpotong.
 */
export function spinText(input: string, random: () => number = Math.random): string {
  return input.replace(/\{([^{}]*\|[^{}]*)\}/g, (_match, group: string) => {
    const options = group.split('|').map((option) => option.trim()).filter(Boolean);
    if (options.length === 0) return '';
    return options[Math.min(options.length - 1, Math.floor(random() * options.length))];
  });
}

/** Isi placeholder lalu acak spintax — dipakai per penerima agar tiap chat unik. */
export function renderTemplate(body: string, ctx: TemplateContext, random: () => number = Math.random): string {
  return spinText(fillTemplate(body, ctx), random);
}

export function waLink(lead: Prospect, body: string, city: string): string | null {
  const phone = normalizeWaPhone(lead.whatsapp ?? lead.phoneRaw);
  if (!phone) return null;
  const message = renderTemplate(body, templateContextFor(lead, city));
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function linkedInXrayUrl(businessName: string, city: string): string {
  const query = `site:linkedin.com/in ("${businessName}" OR "${city}") ("Owner" OR "Founder" OR "Manager")`;
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

export function matchesFilters(lead: Prospect, filters: ProspectFilters): boolean {
  const terms = (filters.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length > 0) {
    const l = lead as Prospect & { ownerName?: string | null };
    const haystack = [
      l.name, l.sector, l.subCategory, l.city, l.address, l.phoneRaw, l.phoneDisplay, l.whatsapp, l.website, l.ownerName,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!terms.every((term) => haystack.includes(term))) return false;
  }
  if (filters.websiteFilter === 'no_website' && lead.website) return false;
  if (filters.websiteFilter === 'has_website' && !lead.website) return false;
  if (filters.phoneOnly && !normalizeWaPhone(lead.whatsapp ?? lead.phoneRaw)) return false;
  if (filters.minRating > 0 && (lead.rating ?? 0) < filters.minRating) return false;
  if (filters.minReviews > 0 && lead.reviews < filters.minReviews) return false;
  return true;
}
