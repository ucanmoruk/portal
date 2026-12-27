import { z } from 'zod';
import { REQUEST_FORM_CSS } from '@/lib/kysRequestFormStyle';
import { KYS_REQUEST_COMPANIES } from '@/lib/kysRequestCompany';

export const serviceTypes = ['Arıza', 'Bakım', 'Kurulum', 'Eğitim', 'Diğer'] as const;
export const serviceStatuses = ['Tamamlandı', 'Takip gerekiyor', 'Parça bekleniyor'] as const;
const short = (max: number) => z.string().trim().max(max).default('');
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const date = new Date(`${v}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === v;
}, 'Geçerli bir tarih girin.');
export const serviceInput = z.object({
  requestKey: z.string().uuid(), date: calendarDate,
  device: z.string().trim().min(1, 'Cihaz / model zorunludur.').max(300), serial: short(150), technician: short(200),
  workDone: z.string().trim().min(1, 'Yapılan işlemleri yazın.').max(10000), parts: short(10000),
  serviceType: z.enum(serviceTypes).default('Arıza'), status: z.enum(serviceStatuses).default('Tamamlandı'),
  issue: short(10000), recommendations: short(10000), contact: short(200), location: short(300),
  nextServiceDate: z.union([calendarDate, z.literal('')]).default(''),
});
export type ServiceInput = z.infer<typeof serviceInput>;
export type ServiceDetails = Pick<ServiceInput, 'serviceType'|'status'|'issue'|'recommendations'|'contact'|'location'|'nextServiceDate'>;
export interface ServiceRecord {
  ID: number; CustomerID: number; ReportDate: string; Device: string; SerialNo: string;
  WorkDone: string; Parts: string; Technician: string; DetailsJson?: string | null;
}
export function serviceDetails(raw: unknown): ServiceDetails {
  let data: Record<string, unknown> = {};
  try { data = typeof raw === 'string' ? JSON.parse(raw) : {}; } catch { /* Legacy report. */ }
  if (!data || typeof data !== 'object' || Array.isArray(data)) data = {};
  return {
    serviceType: serviceTypes.includes(data.serviceType as typeof serviceTypes[number]) ? data.serviceType as ServiceDetails['serviceType'] : 'Diğer',
    status: serviceStatuses.includes(data.status as typeof serviceStatuses[number]) ? data.status as ServiceDetails['status'] : 'Tamamlandı',
    issue: String(data.issue || ''), recommendations: String(data.recommendations || ''), contact: String(data.contact || ''),
    location: String(data.location || ''), nextServiceDate: String(data.nextServiceDate || ''),
  };
}
export const escapeServiceHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export const serviceDate = (v: unknown) => {
  if (!v) return '—';
  const s = v instanceof Date ? v.toISOString() : String(v);
  return s.slice(0, 10).split('-').reverse().join('.');
};
export function serviceReportDocument(report: ServiceRecord, customer: {name: string;address?: string}, logo: string) {
  const d = serviceDetails(report.DetailsJson), e = escapeServiceHtml, brand = KYS_REQUEST_COMPANIES.Spektrotek;
  const field = (label: string, value: unknown) => `<div><dt>${e(label)}</dt><dd>${e(value || '—')}</dd></div>`;
  const section = (label: string, value: unknown) => `<section class="service-section"><h2>${e(label)}</h2><p>${e(value || '—')}</p></section>`;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Servis raporu SR-${Number(report.ID)}</title><style>
  *{box-sizing:border-box}body{margin:0}${REQUEST_FORM_CSS}
  @page{size:A4;margin:14mm}.kys-request-form-page{padding:0;background:white}.kys-request-form-paper{padding:0;box-shadow:none;max-width:none}
  .service-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px 24px;margin:20px 0;font-size:11px}.service-grid div{break-inside:avoid;min-width:0}.service-grid dt{color:#6e6e73;margin-bottom:4px}.service-grid dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
  .service-section h2{font-size:13px;border-bottom:1px solid #d2d2d7;padding-bottom:7px;break-after:avoid}.service-section p{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;line-height:1.6;orphans:3;widows:3}.service-section{margin-top:18px}
  .service-signatures{display:flex;gap:40px;margin-top:35px;break-inside:avoid;font-size:11px}.service-signatures>div{flex:1;border-top:1px solid #d2d2d7;padding-top:9px}.service-signatures p{color:#6e6e73;font-size:10px}
  </style></head><body><main class="kys-request-form-page"><article class="kys-request-form-paper">
  <header class="kys-request-form-header"><div><img class="kys-request-form-logo" src="${e(logo)}" alt="Spektrotek"></div><div class="kys-request-form-title"><h1>Servis Raporu</h1><dl class="kys-request-form-orderMeta"><div><dt>Rapor no</dt><dd>SR-${Number(report.ID)}</dd></div><div><dt>Servis tarihi</dt><dd>${serviceDate(report.ReportDate)}</dd></div></dl></div></header>
  <dl class="service-grid">${field('Müşteri',customer.name)}${field('Servis türü / sonuç',`${d.serviceType} / ${d.status}`)}${field('Adres / servis yeri',d.location || customer.address)}${field('Müşteri yetkilisi',d.contact)}${field('Cihaz / model',report.Device)}${field('Seri numarası',report.SerialNo)}${field('Teknisyen',report.Technician)}${field('Sonraki servis tarihi',d.nextServiceDate ? serviceDate(d.nextServiceDate) : '')}</dl>
  ${section('Bildirilen arıza / servis talebi',d.issue)}${section('Yapılan işlemler ve bulgular',report.WorkDone)}${section('Kullanılan parçalar / sarflar',report.Parts)}${section('Öneriler ve takip işlemleri',d.recommendations)}
  <div class="service-signatures"><div>Servis yetkilisi: ${e(report.Technician || '—')}<p>İmza</p></div><div>Müşteri yetkilisi: ${e(d.contact || '—')}<p>İmza / kaşe</p></div></div>
  <section class="kys-request-form-companyDetails"><strong>${e(brand.name)}</strong><p>${e(brand.address)}</p><p>${e(brand.website)} · ${e(brand.email)} · ${e(brand.phone)}</p></section>
  </article></main></body></html>`;
}
export const serviceMailInput = z.object({
  requestKey: z.string().uuid(),
  to: z.array(z.string().trim().email().max(254)).min(1).max(10),
  cc: z.array(z.string().trim().email().max(254)).max(10).default([]),
  subject: z.string().trim().min(1).max(200).refine(v => !/[\r\n]/.test(v)),
  message: z.string().trim().max(10000).default(''),
});
