// Root Kozmetik ürününü Trendyol'a gönderme ve gönderim durumunu güncelleme.
import { getUrun, saveTrendyol, type UrunDetay } from "@/lib/rootKozUrunStore";
import { icindekilerAnaliz } from "@/lib/rootKozUrunIcindekiler";
import { inciListesi } from "@/lib/rootKozUrunIcerik";
import { trendyolAciklamaHtml, trendyolEksikler, type TrendyolGonderim } from "@/lib/rootKozUrunTrendyolVeri";
import {
  TrendyolHata, batchDurum, gorselToken, kategoriOzellikleri, onayDurumu, publicTaban, trendyolConfig, urunGonder,
  type TrendyolConfig, type TrendyolUrunItem,
} from "@/lib/rootKozTrendyol";

/** Trendyol görsel sırası: 1 ana (yoksa ürün ana görseli), 2–5 şablon/elle yüklenen. En fazla 8. */
export const TRENDYOL_GORSEL_SIRASI = ["g1", "g2", "t3", "t4", "t5"] as const;
export function trendyolGorselleri(u: Pick<UrunDetay, "id" | "gorseller">): string[] {
  const turler = TRENDYOL_GORSEL_SIRASI.filter(t => u.gorseller.includes(t)) as string[];
  if (!turler.includes("g1") && u.gorseller.includes("ana")) turler.unshift("ana");
  return turler.slice(0, 8);
}

export type GonderimSonucu = { gonderildi: boolean; mesaj: string; eksikler?: string[]; gonderim?: TrendyolGonderim };

async function hazirla(c: TrendyolConfig, urun: UrunDetay) {
  const t = urun.trendyol;
  const turler = trendyolGorselleri(urun);
  const zorunlu = t.categoryId ? (await kategoriOzellikleri(c, t.categoryId, false)).filter(o => o.zorunlu) : [];
  const eksikler = trendyolEksikler(t, urun, turler.length, zorunlu);
  const taban = publicTaban();
  if (!/^https:\/\//.test(taban)) eksikler.push("Görseller için herkese açık HTTPS adresi (canlı sunucu; NEXTAUTH_URL / PORTAL_PUBLIC_URL)");
  const inci = inciListesi(await icindekilerAnaliz(urun.icindekiler));
  const item: TrendyolUrunItem = {
    barcode: urun.barkod, title: urun.icerik.trendyol.baslik.trim().slice(0, 100),
    productMainId: t.productMainId || urun.barkod, stockCode: t.stockCode || urun.barkod,
    brandId: t.brandId!, categoryId: t.categoryId!, quantity: t.quantity ?? 0,
    description: trendyolAciklamaHtml(urun.icerik, inci), origin: t.origin,
    listPrice: t.listPrice ?? 0, salePrice: t.salePrice ?? 0, vatRate: t.vatRate,
    images: turler.map(tur => ({ url: `${taban}/api/root-koz-gorsel/${gorselToken(urun.id, tur)}.jpg` })),
    attributes: t.ozellikler.map(o => (o.attributeValueId ? { attributeId: o.attributeId, attributeValueId: o.attributeValueId } : { attributeId: o.attributeId, customAttributeValue: o.deger.slice(0, 200) })),
  };
  if (t.dimensionalWeight != null) item.dimensionalWeight = t.dimensionalWeight;
  if (t.cargoProvider) item.cargoProviders = [t.cargoProvider];
  if (t.shipmentAddressId) item.shipmentAddressId = t.shipmentAddressId;
  if (t.returningAddressId) item.returningAddressId = t.returningAddressId;
  return { item, eksikler };
}

/** Ürünü Trendyol onay kuyruğuna gönderir. Daha önce başarıyla gönderildiyse tekrar göndermez. */
export async function trendyolaGonder(urunId: number, zorla = false): Promise<GonderimSonucu> {
  const c = await trendyolConfig();
  if (!c) return { gonderildi: false, mesaj: "Trendyol API ayarları yapılmadı." };
  const urun = await getUrun(urunId);
  if (!urun) return { gonderildi: false, mesaj: "Ürün bulunamadı." };
  const onceki = urun.trendyol.gonderim;
  if (!zorla && onceki && onceki.durum !== "Hata" && onceki.durum !== "Reddedildi") {
    return { gonderildi: false, mesaj: `Ürün Trendyol'a daha önce gönderildi (${onceki.durum}).`, gonderim: onceki };
  }
  const { item, eksikler } = await hazirla(c, urun);
  if (eksikler.length) return { gonderildi: false, mesaj: "Trendyol bilgileri eksik.", eksikler };
  let gonderim: TrendyolGonderim;
  try {
    const batchRequestId = await urunGonder(c, item);
    gonderim = { batchRequestId, tarih: new Date().toISOString(), durum: "Kuyrukta", hatalar: [] };
  } catch (e) {
    gonderim = { batchRequestId: "", tarih: new Date().toISOString(), durum: "Hata", hatalar: [e instanceof Error ? e.message : "Gönderilemedi."] };
  }
  await saveTrendyol(urunId, { ...urun.trendyol, gonderim });
  return { gonderildi: gonderim.durum === "Kuyrukta", mesaj: gonderim.durum === "Kuyrukta" ? "Ürün Trendyol onay kuyruğuna gönderildi." : gonderim.hatalar[0], gonderim };
}

/** Gönderim durumunu Trendyol'dan yeniler (toplu işlem sonucu 4 saat saklanır; sonra onay listesine bakılır). */
export async function trendyolDurumYenile(urunId: number): Promise<TrendyolGonderim | null> {
  const c = await trendyolConfig();
  const urun = await getUrun(urunId);
  const g = urun?.trendyol.gonderim;
  if (!c || !urun || !g || g.durum === "Hata") return g ?? null;
  let yeni: TrendyolGonderim = { ...g, kontrol: new Date().toISOString() };
  try {
    if (g.durum === "Kuyrukta" && g.batchRequestId) {
      const b = await batchDurum(c, g.batchRequestId).catch(e => { if (e instanceof TrendyolHata && e.status === 404) return null; throw e; });
      if (b && !b.tamamlandi) { await saveTrendyol(urunId, { ...urun.trendyol, gonderim: yeni }); return yeni; }
      if (b && !b.basarili) {
        yeni = { ...yeni, durum: "Hata", hatalar: b.hatalar.length ? b.hatalar : ["Trendyol ürünü kabul etmedi."] };
        await saveTrendyol(urunId, { ...urun.trendyol, gonderim: yeni });
        return yeni;
      }
    }
    const o = await onayDurumu(c, urun.barkod);
    yeni = { ...yeni, durum: o.durum === "Bilinmiyor" ? (g.durum === "Kuyrukta" ? "Onay bekliyor" : g.durum) : o.durum, hatalar: o.nedenler, belgeGerekli: o.belgeGerekli };
  } catch (e) {
    yeni = { ...yeni, hatalar: [`Durum alınamadı: ${e instanceof Error ? e.message : ""}`] };
  }
  await saveTrendyol(urunId, { ...urun.trendyol, gonderim: yeni });
  return yeni;
}

/** UI için: eksikler ve gönderilecek görsel sayısı (gönderim yapmadan). */
export async function trendyolOnKontrol(urunId: number) {
  const c = await trendyolConfig();
  const urun = await getUrun(urunId);
  if (!urun) return null;
  if (!c) return { ayarli: false, eksikler: [] as string[], gorselSayisi: trendyolGorselleri(urun).length };
  const { item, eksikler } = await hazirla(c, urun);
  return { ayarli: true, eksikler, gorselSayisi: item.images.length };
}
