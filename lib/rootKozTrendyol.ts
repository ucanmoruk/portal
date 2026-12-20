// Root Kozmetik ürün listesi — Trendyol Partner API (ürün V2) istemcisi.
// Doküman: developers.trendyol.com (ürün-yaratma-v2, toplu-işlem-kontrolü, kategori-özellik V2…).
// V1 ürün servisleri 15.10.2026'da kapandı; yalnızca V2 kullanılır.
import { createHmac, timingSafeEqual } from "node:crypto";
import { getAllSettings, setSettings } from "@/lib/settings";

export type TrendyolOrtam = "prod" | "stage";
export type TrendyolConfig = { sellerId: string; apiKey: string; apiSecret: string; ortam: TrendyolOrtam };

const BASE: Record<TrendyolOrtam, string> = { prod: "https://apigw.trendyol.com", stage: "https://stageapigw.trendyol.com" };

/** Kayıtlı ayarlar (Ürün Listesi → Trendyol ayarları) önceliklidir; yoksa ortam değişkenleri. */
export async function trendyolConfig(): Promise<TrendyolConfig | null> {
  let s: Record<string, string> = {};
  try { s = await getAllSettings(); } catch { /* DB yoksa env */ }
  const sellerId = (s.TRENDYOL_SELLER_ID || process.env.TRENDYOL_SELLER_ID || "").trim();
  const apiKey = (s.TRENDYOL_API_KEY || process.env.TRENDYOL_API_KEY || "").trim();
  const apiSecret = (s.TRENDYOL_API_SECRET || process.env.TRENDYOL_API_SECRET || "").trim();
  const ortam: TrendyolOrtam = (s.TRENDYOL_ORTAM || process.env.TRENDYOL_ORTAM) === "stage" ? "stage" : "prod";
  return sellerId && apiKey && apiSecret ? { sellerId, apiKey, apiSecret, ortam } : null;
}

export async function saveTrendyolConfig(v: { sellerId: string; apiKey?: string; apiSecret?: string; ortam: TrendyolOrtam }) {
  const updates: Record<string, string> = { TRENDYOL_SELLER_ID: v.sellerId, TRENDYOL_ORTAM: v.ortam };
  if (v.apiKey) updates.TRENDYOL_API_KEY = v.apiKey;
  if (v.apiSecret) updates.TRENDYOL_API_SECRET = v.apiSecret;
  await setSettings(updates);
}

export class TrendyolHata extends Error {
  constructor(message: string, public status = 502, public detay?: unknown) { super(message); }
}

async function ty<T>(c: TrendyolConfig, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE[c.ortam]}${path.replace("{sellerId}", encodeURIComponent(c.sellerId))}`, {
    ...init,
    signal: AbortSignal.timeout(30000),
    headers: {
      Authorization: `Basic ${Buffer.from(`${c.apiKey}:${c.apiSecret}`).toString("base64")}`,
      // Trendyol zorunlu kılar; yoksa 403 döner.
      "User-Agent": `${c.sellerId} - SelfIntegration`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const mesaj = res.status === 401 ? "Trendyol API anahtarı/şifresi hatalı."
      : res.status === 403 ? "Trendyol erişimi reddetti (Satıcı ID / User-Agent)."
      : res.status === 429 ? "Trendyol istek limiti aşıldı; biraz sonra tekrar deneyin."
      : res.status === 503 && c.ortam === "stage" ? "Trendyol test ortamı bu sunucunun IP adresine kapalı (IP tanımlatılmalı)."
      : `Trendyol isteği başarısız (HTTP ${res.status}).`;
    const ayrinti = trendyolHataMetni(data);
    throw new TrendyolHata(ayrinti ? `${mesaj} ${ayrinti}` : mesaj, res.status, data);
  }
  return data as T;
}

/** Trendyol hata gövdelerinden okunabilir metin çıkarır (şekil dokümanda sabit değil). */
function trendyolHataMetni(data: unknown): string {
  if (!data || typeof data !== "object") return typeof data === "string" ? data.slice(0, 300) : "";
  const d = data as Record<string, unknown>;
  const errors = Array.isArray(d.errors) ? d.errors : [];
  const parts = errors.map(e => (e && typeof e === "object" ? String((e as Record<string, unknown>).message ?? (e as Record<string, unknown>).key ?? "") : String(e)));
  if (d.message) parts.unshift(String(d.message));
  return parts.filter(Boolean).join(" · ").slice(0, 500);
}

// ── Sözlükler ───────────────────────────────────────────────────────────────
export type Marka = { id: number; name: string };
export async function markaAra(c: TrendyolConfig, ad: string): Promise<Marka[]> {
  // by-name büyük/küçük harfe duyarlıdır: girilen ve büyük harfli hali denenir.
  const denemeler = [...new Set([ad.trim(), ad.trim().toLocaleUpperCase("tr-TR")])].filter(Boolean);
  const out = new Map<number, Marka>();
  for (const q of denemeler) {
    const r = await ty<unknown>(c, `/integration/product/brands/by-name?name=${encodeURIComponent(q)}`).catch(e => { if (e instanceof TrendyolHata && e.status === 404) return []; throw e; });
    for (const m of Array.isArray(r) ? r : []) if (m?.id) out.set(Number(m.id), { id: Number(m.id), name: String(m.name) });
  }
  return [...out.values()];
}

type KategoriDugum = { id: number; name: string; subCategories?: KategoriDugum[] };
export type Kategori = { id: number; ad: string; yol: string };
let kategoriOnbellek: { at: number; yapraklar: Kategori[] } | null = null;

/** Kategori ağacı büyük; yaprakları düzleştirip 1 gün bellekte tutar (doküman haftalık yenilemeyi önerir). */
async function yapraklar(c: TrendyolConfig): Promise<Kategori[]> {
  if (kategoriOnbellek && Date.now() - kategoriOnbellek.at < 24 * 3600 * 1000) return kategoriOnbellek.yapraklar;
  const r = await ty<{ categories?: KategoriDugum[] } | KategoriDugum[]>(c, "/integration/product/product-categories");
  const kok = Array.isArray(r) ? r : r?.categories || [];
  const out: Kategori[] = [];
  const gez = (d: KategoriDugum, yol: string[]) => {
    const y = [...yol, d.name];
    if (!d.subCategories?.length) out.push({ id: d.id, ad: d.name, yol: y.join(" › ") });
    else d.subCategories.forEach(s => gez(s, y));
  };
  kok.forEach(d => gez(d, []));
  kategoriOnbellek = { at: Date.now(), yapraklar: out };
  return out;
}

export async function kategoriAra(c: TrendyolConfig, q: string): Promise<Kategori[]> {
  const aranan = q.trim().toLocaleLowerCase("tr-TR");
  if (aranan.length < 2) return [];
  const kelimeler = aranan.split(/\s+/);
  return (await yapraklar(c))
    .filter(k => { const y = k.yol.toLocaleLowerCase("tr-TR"); return kelimeler.every(w => y.includes(w)); })
    .sort((a, b) => Number(!a.ad.toLocaleLowerCase("tr-TR").includes(aranan)) - Number(!b.ad.toLocaleLowerCase("tr-TR").includes(aranan)) || a.yol.length - b.yol.length)
    .slice(0, 40);
}

export type KategoriOzellik = {
  id: number; ad: string; zorunlu: boolean; ozelDeger: boolean; coklu: boolean; varyant: boolean;
  degerler: { id: number; ad: string }[];
};

export async function kategoriOzellikleri(c: TrendyolConfig, categoryId: number, degerlerle = true): Promise<KategoriOzellik[]> {
  type Ham = { attribute?: { id: number; name: string }; required?: boolean; allowCustom?: boolean; allowMultipleAttributeValues?: boolean; varianter?: boolean; slicer?: boolean };
  const r = await ty<{ categoryAttributes?: Ham[] }>(c, `/integration/product/categories/${categoryId}/attributes`);
  const ozellikler = (r?.categoryAttributes || []).filter(a => a.attribute?.id);
  const out: KategoriOzellik[] = [];
  // Değerler ayrı serviste; okuma limiti geniş ama sıralı ve sayfa başı 1000 ile sınırlı tutulur.
  for (const a of ozellikler) {
    const v = !degerlerle ? { content: [] } : await ty<{ content?: { attributeValueId: number; attributeValue: string }[] }>(
      c, `/integration/product/categories/${categoryId}/attributes/${a.attribute!.id}/values?page=0&size=1000`,
    ).catch(() => ({ content: [] }));
    out.push({
      id: a.attribute!.id, ad: a.attribute!.name, zorunlu: Boolean(a.required), ozelDeger: Boolean(a.allowCustom),
      coklu: Boolean(a.allowMultipleAttributeValues), varyant: Boolean(a.varianter || a.slicer),
      degerler: (v?.content || []).map(x => ({ id: Number(x.attributeValueId), ad: String(x.attributeValue) })),
    });
  }
  return out.sort((a, b) => Number(b.zorunlu) - Number(a.zorunlu));
}

export async function kargoFirmalari(c: TrendyolConfig): Promise<{ code: string; name: string }[]> {
  const r = await ty<unknown>(c, "/integration/product/lookup/cargo-providers");
  return (Array.isArray(r) ? r : []).map((x: { code?: string; name?: string }) => ({ code: String(x.code ?? ""), name: String(x.name ?? x.code ?? "") })).filter(x => x.code);
}

export type Adres = { id: number; tur: string; sevkiyat: boolean; iade: boolean; varsayilan: boolean; metin: string };
export async function adresler(c: TrendyolConfig): Promise<Adres[]> {
  type Ham = { id: number; addressType?: string; isShipmentAddress?: boolean; isReturningAddress?: boolean; isDefault?: boolean; city?: string; district?: string; fullAddress?: string };
  const r = await ty<{ supplierAddresses?: Ham[] }>(c, "/integration/sellers/{sellerId}/addresses");
  return (r?.supplierAddresses || []).map(a => ({
    id: Number(a.id), tur: String(a.addressType ?? ""), sevkiyat: Boolean(a.isShipmentAddress), iade: Boolean(a.isReturningAddress),
    varsayilan: Boolean(a.isDefault), metin: [a.district, a.city].filter(Boolean).join(" / ") || String(a.fullAddress ?? "").slice(0, 80),
  }));
}

// ── Ürün gönderimi ──────────────────────────────────────────────────────────
export type TrendyolUrunItem = {
  barcode: string; title: string; productMainId: string; brandId: number; categoryId: number; quantity: number;
  stockCode?: string; dimensionalWeight?: number; description: string; origin: string; listPrice: number; salePrice: number;
  vatRate: number; cargoProviders?: string[]; shipmentAddressId?: number; returningAddressId?: number;
  images: { url: string }[];
  attributes: ({ attributeId: number; attributeValueId: number } | { attributeId: number; customAttributeValue: string })[];
};

export async function urunGonder(c: TrendyolConfig, item: TrendyolUrunItem): Promise<string> {
  const r = await ty<Record<string, unknown>>(c, "/integration/product/sellers/{sellerId}/v2/products", { method: "POST", body: JSON.stringify({ items: [item] }) });
  const id = r?.batchRequestId ?? (r?.data as Record<string, unknown> | undefined)?.batchRequestId;
  if (!id) throw new TrendyolHata("Trendyol yanıtında batchRequestId bulunamadı.", 502, r);
  return String(id);
}

export type BatchSonuc = { tamamlandi: boolean; basarili: boolean; hatalar: string[] };
export async function batchDurum(c: TrendyolConfig, batchId: string): Promise<BatchSonuc> {
  type Item = { status?: string; failureReasons?: unknown[] };
  const r = await ty<{ status?: string; items?: Item[] }>(c, `/integration/product/sellers/{sellerId}/products/batch-requests/${encodeURIComponent(batchId)}`);
  const items = r?.items || [];
  const hatalar = items.flatMap(i => (i.failureReasons || []).map(f => (typeof f === "string" ? f : String((f as Record<string, unknown>)?.message ?? JSON.stringify(f)))));
  const tamamlandi = r?.status === "COMPLETED" || (items.length > 0 && items.every(i => i.status === "SUCCESS" || i.status === "FAILED"));
  return { tamamlandi, basarili: tamamlandi && items.length > 0 && items.every(i => i.status === "SUCCESS"), hatalar };
}

/** Onay kuyruğundaki durum: rejected / pendingApproval; listede yoksa onaylanmış olabilir. */
export async function onayDurumu(c: TrendyolConfig, barkod: string): Promise<{ durum: "Reddedildi" | "Onay bekliyor" | "Onaylandı" | "Bilinmiyor"; nedenler: string[]; belgeGerekli: boolean }> {
  type Ham = { barcode?: string; status?: string; docNeeded?: boolean; rejectReasonDetails?: { rejectReason?: string; rejectReasonDetail?: string }[] };
  const listele = (r: unknown): Ham[] => {
    const o = r as Record<string, unknown> | null;
    const arr = (Array.isArray(r) ? r : (o?.content ?? o?.products ?? o?.items)) as unknown;
    return Array.isArray(arr) ? (arr as Ham[]) : [];
  };
  const bekleyen = listele(await ty<unknown>(c, `/integration/product/sellers/{sellerId}/products/unapproved?barcode=${encodeURIComponent(barkod)}`).catch(() => null))
    .find(p => !p.barcode || p.barcode === barkod);
  if (bekleyen) {
    const red = /reject/i.test(String(bekleyen.status));
    return {
      durum: red ? "Reddedildi" : "Onay bekliyor",
      nedenler: (bekleyen.rejectReasonDetails || []).map(d => [d.rejectReason, d.rejectReasonDetail].filter(Boolean).join(": ")).filter(Boolean),
      belgeGerekli: Boolean(bekleyen.docNeeded),
    };
  }
  const onayli = listele(await ty<unknown>(c, `/integration/product/sellers/{sellerId}/products/approved?barcode=${encodeURIComponent(barkod)}`).catch(() => null));
  return { durum: onayli.length ? "Onaylandı" : "Bilinmiyor", nedenler: [], belgeGerekli: false };
}

// ── Herkese açık, imzalı görsel bağlantıları (Trendyol görselleri URL'den indirir) ──
function imza(urunId: number, tur: string) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET tanımlı değil; görsel bağlantısı imzalanamaz.");
  return createHmac("sha256", secret).update(`root-koz-gorsel:${urunId}:${tur}`).digest("hex").slice(0, 32);
}
export function gorselToken(urunId: number, tur: string) { return `${urunId}-${tur}-${imza(urunId, tur)}`; }
export function gorselTokenCoz(token: string): { urunId: number; tur: string } | null {
  const m = token.match(/^(\d+)-([a-z0-9]+)-([a-f0-9]{32})$/);
  if (!m) return null;
  const beklenen = Buffer.from(imza(Number(m[1]), m[2]));
  const gelen = Buffer.from(m[3]);
  return beklenen.length === gelen.length && timingSafeEqual(beklenen, gelen) ? { urunId: Number(m[1]), tur: m[2] } : null;
}
export function publicTaban(): string {
  return (process.env.PORTAL_PUBLIC_URL || process.env.NEXTAUTH_URL || "").replace(/\/+$/, "");
}
