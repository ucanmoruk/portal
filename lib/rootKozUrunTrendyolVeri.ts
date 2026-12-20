// Root Kozmetik ürününün Trendyol'a özel bilgileri (marka, kategori, özellikler,
// fiyat, stok…) ve gönderim durumu. Saf modül: sunucu ve istemci birlikte kullanır.
import type { UrunIcerik } from "@/lib/rootKozUrunIcerik";

export type TrendyolOzellikDegeri = { attributeId: number; ad: string; attributeValueId?: number; deger: string; ozel?: boolean };

export type TrendyolGonderim = {
  batchRequestId: string; tarih: string;
  durum: "Kuyrukta" | "Hata" | "Onay bekliyor" | "Reddedildi" | "Onaylandı" | "Bilinmiyor";
  hatalar: string[]; belgeGerekli?: boolean; kontrol?: string;
};

export type TrendyolVeri = {
  brandId: number | null; brandName: string;
  categoryId: number | null; categoryName: string;
  ozellikler: TrendyolOzellikDegeri[];
  productMainId: string; stockCode: string;
  quantity: number | null; listPrice: number | null; salePrice: number | null; vatRate: number;
  dimensionalWeight: number | null; origin: string;
  cargoProvider: string; shipmentAddressId: number | null; returningAddressId: number | null;
  gonderim: TrendyolGonderim | null;
};

export const KDV_ORANLARI = [0, 1, 10, 20];

export function bosTrendyol(): TrendyolVeri {
  return {
    brandId: null, brandName: "", categoryId: null, categoryName: "", ozellikler: [],
    productMainId: "", stockCode: "", quantity: null, listPrice: null, salePrice: null, vatRate: 20,
    dimensionalWeight: null, origin: "TR", cargoProvider: "", shipmentAddressId: null, returningAddressId: null, gonderim: null,
  };
}

export function trendyolOku(raw: unknown): TrendyolVeri {
  const b = bosTrendyol();
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw); } catch { return b; } }
  if (!v || typeof v !== "object") return b;
  const o = v as Record<string, unknown>;
  const n = (x: unknown) => (x === null || x === undefined || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);
  const s = (x: unknown, max = 200) => String(x ?? "").trim().slice(0, max);
  return {
    brandId: n(o.brandId), brandName: s(o.brandName), categoryId: n(o.categoryId), categoryName: s(o.categoryName, 400),
    ozellikler: (Array.isArray(o.ozellikler) ? o.ozellikler : []).map(x => (x && typeof x === "object" ? x as Record<string, unknown> : {}))
      .map(x => ({ attributeId: Number(x.attributeId), ad: s(x.ad), attributeValueId: n(x.attributeValueId) ?? undefined, deger: s(x.deger), ozel: Boolean(x.ozel) }))
      .filter(x => Number.isFinite(x.attributeId) && (x.attributeValueId || x.deger)),
    productMainId: s(o.productMainId, 40), stockCode: s(o.stockCode, 100),
    quantity: n(o.quantity), listPrice: n(o.listPrice), salePrice: n(o.salePrice),
    vatRate: KDV_ORANLARI.includes(Number(o.vatRate)) ? Number(o.vatRate) : 20,
    dimensionalWeight: n(o.dimensionalWeight), origin: s(o.origin, 2).toUpperCase() || "TR",
    cargoProvider: s(o.cargoProvider, 40), shipmentAddressId: n(o.shipmentAddressId), returningAddressId: n(o.returningAddressId),
    gonderim: o.gonderim && typeof o.gonderim === "object" ? o.gonderim as TrendyolGonderim : null,
  };
}

/** Gönderimden önce eksik/hatalı alanlar. Boş liste → gönderilebilir. */
export function trendyolEksikler(
  t: TrendyolVeri,
  u: { barkod: string; icerik: UrunIcerik },
  gorselSayisi: number,
  zorunluOzellikler: { id: number; ad: string }[] = [],
): string[] {
  const e: string[] = [];
  if (!u.barkod) e.push("Ürün barkodu");
  else if (!/^[0-9A-Za-z._-]{1,40}$/.test(u.barkod)) e.push("Barkod yalnızca harf, rakam ve . - _ içerebilir (en fazla 40)");
  if (!u.icerik.trendyol.baslik.trim()) e.push("Trendyol başlığı");
  else if (u.icerik.trendyol.baslik.length > 100) e.push("Trendyol başlığı 100 karakteri geçmemeli");
  if (!u.icerik.trendyol.aciklama.trim()) e.push("Trendyol açıklaması");
  if (!t.brandId) e.push("Marka");
  if (!t.categoryId) e.push("Kategori");
  for (const z of zorunluOzellikler) if (!t.ozellikler.some(o => o.attributeId === z.id)) e.push(`Zorunlu özellik: ${z.ad}`);
  if (t.quantity == null || t.quantity < 0) e.push("Stok adedi");
  if (!t.salePrice || t.salePrice <= 0) e.push("Satış fiyatı");
  if (!t.listPrice || t.listPrice <= 0) e.push("Liste fiyatı");
  else if (t.salePrice && t.listPrice < t.salePrice) e.push("Liste fiyatı satış fiyatından küçük olamaz");
  if (!/^[A-Z]{2}$/.test(t.origin)) e.push("Menşei (2 harfli ülke kodu)");
  if (!gorselSayisi) e.push("En az bir Trendyol görseli (kaydedilmiş)");
  return e;
}

const kacis = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Trendyol açıklaması HTML kabul eder (≤30.000 karakter). */
export function trendyolAciklamaHtml(i: UrunIcerik, inci: string): string {
  const paragraflar = i.trendyol.aciklama.split(/\n{2,}|\r\n\r\n/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p>${kacis(p).replace(/\n/g, "<br>")}</p>`);
  const ozellik = i.trendyol.ozellikler.map(o => o.trim()).filter(Boolean);
  const html = [
    ...paragraflar,
    ozellik.length ? `<ul>${ozellik.map(o => `<li>${kacis(o)}</li>`).join("")}</ul>` : "",
    inci ? `<p><strong>İçindekiler:</strong> ${kacis(inci)}</p>` : "",
  ].filter(Boolean).join("");
  return html.slice(0, 30000);
}
