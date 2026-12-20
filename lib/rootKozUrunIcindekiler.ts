// Root Kozmetik ürün içindekiler kontrolü — CosIng (rCosing) ve Kozmetik
// Yönetmeliği ekleri (rUGDYonetmelik) üzerinden. Formül Kontrol ile aynı
// katalog tablolarını okur; bir bileşenin birden fazla eki ("III/98 V/3")
// olduğunda her eki ayrı değerlendirir.
import { ugdPool } from "@/lib/db";
import type { IcindekiAnaliz, IcindekiEk, IcindekiSatir, IcindekiUyari } from "@/lib/rootKozUrunIcerik";

type Row = Record<string, unknown>;
const text = (v: unknown) => String(v ?? "").trim();
const norm = (v: unknown) => text(v).toLocaleUpperCase("tr-TR").replace(/İ/g, "I").replace(/\s+/g, " ");

const EK_ADI: Record<string, string> = {
  II: "Ek II · Yasaklı madde", III: "Ek III · Kısıtlı madde", IV: "Ek IV · Renklendirici",
  V: "Ek V · Koruyucu", VI: "Ek VI · UV filtre",
};

/** "0,5 %", "1.0%", "(a) 3.0% (b) 2.0%" → yüzde değerleri */
function yuzdeler(maks: string): number[] {
  return [...new Set([...maks.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map(m => Number(m[1].replace(",", "."))).filter(Number.isFinite))];
}
const yuzde = (n: number) => `%${String(n).replace(".", ",")}`;
const kisalt = (t: string, n = 220) => { const s = t.replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n)}…` : s; };

function uyarilar(s: IcindekiSatir, eslesti: boolean, kategori: string, ekler: IcindekiEk[]): IcindekiUyari[] {
  const out: IcindekiUyari[] = [];
  if (!eslesti) out.push({ seviye: "kanit", mesaj: "CosIng kataloğunda bulunamadı; INCI adını kontrol edin." });
  for (const e of ekler) {
    if (e.num.startsWith("II/")) { out.push({ seviye: "yasak", mesaj: `${e.num}: Kozmetik üründe kullanımı yasak.` }); continue; }
    const limitler = yuzdeler(e.maks);
    const kapsam = e.urunTipi ? ` (yalnızca: ${kisalt(e.urunTipi, 80)})` : "";
    if (limitler.length === 1 && s.miktar != null && s.miktar > limitler[0]) {
      out.push({ seviye: "yasak", mesaj: `${e.num}: ${yuzde(s.miktar)} oran, izin verilen en yüksek ${yuzde(limitler[0])} sınırını aşıyor${kapsam}.` });
    } else if (limitler.length > 1) {
      out.push({ seviye: "bilgi", mesaj: `${e.num}: Sınır ürün tipine göre değişir (${limitler.map(yuzde).join(" / ")}); ürün tipini kontrol edin.` });
    } else if (limitler.length === 1 && s.miktar == null) {
      out.push({ seviye: "bilgi", mesaj: `${e.num}: En yüksek ${yuzde(limitler[0])}${kapsam}; oran girilmediği için kontrol edilemedi.` });
    }
    // Ek IV'te bu kolon etiket uyarısı değil, kullanım/saflık koşulu içerir.
    if (e.etiket) out.push(e.num.startsWith("IV/")
      ? { seviye: "bilgi", mesaj: `${e.num}: Kullanım koşulu — ${kisalt(e.etiket)}` }
      : { seviye: "kanit", mesaj: `${e.num}: Etikette uyarı zorunlu olabilir — ${kisalt(e.etiket)}` });
  }
  if (/alerjen/i.test(kategori)) {
    out.push({ seviye: "bilgi", mesaj: "Alerjen: durulanmayan üründe %0,001, durulanan üründe %0,01 üzerindeyse INCI listesinde ayrıca yazılmalıdır." });
  }
  return out;
}

export async function icindekilerAnaliz(satirlar: IcindekiSatir[]): Promise<IcindekiAnaliz[]> {
  if (!satirlar.length) return [];
  const pool = await ugdPool;
  const adlar = [...new Set(satirlar.map(s => norm(s.inci)).filter(Boolean))].slice(0, 250);
  const q = pool.request();
  const kosul = adlar.map((ad, i) => { q.input(`a${i}`, ad); return `INCIName=@a${i} OR Cas=@a${i}`; });
  const katalog: Row[] = kosul.length
    ? (await q.query(`SELECT ID, INCIName, Cas, Functions, Regulation, Kategori FROM rCosing WHERE ${kosul.map(k => `(${k})`).join(" OR ")} ORDER BY ID`)).recordset
    : [];

  const nums = [...new Set(katalog.flatMap(r => text(r.Regulation).split(/\s+/)).filter(n => /^[IV]+\/\w+/i.test(n)))];
  const yq = pool.request();
  const ykosul = nums.map((n, i) => { yq.input(`n${i}`, n); return `Num=@n${i}`; });
  const yonetmelik: Row[] = ykosul.length
    ? (await yq.query(`SELECT Num, INCI, UrunTipi, Maks, Diger, Etiket FROM rUGDYonetmelik WHERE ${ykosul.join(" OR ")} ORDER BY ID`)).recordset
    : [];

  const ekBul = (num: string): IcindekiEk => {
    const rows = yonetmelik.filter(r => norm(r.Num) === norm(num));
    const ilk = (k: string) => text(rows.find(r => text(r[k]))?.[k]);
    const ek = num.split("/")[0].toUpperCase();
    return { num, ek: EK_ADI[ek] || `Ek ${ek}`, madde: ilk("INCI"), urunTipi: ilk("UrunTipi"), maks: ilk("Maks"), diger: ilk("Diger"), etiket: ilk("Etiket") };
  };

  return satirlar.map(s => {
    const ad = norm(s.inci);
    const c = katalog.find(r => norm(r.INCIName) === ad || norm(r.Cas) === ad);
    const eslesti = Boolean(c);
    const kategori = text(c?.Kategori);
    const ekler = text(c?.Regulation).split(/\s+/).filter(n => /^[IV]+\/\w+/i.test(n)).map(ekBul);
    return {
      ...s, eslesti, inciAdi: text(c?.INCIName) || s.inci.trim().toUpperCase(), kategori, ekler,
      fonksiyonlar: [...new Set(text(c?.Functions).split(/\r?\n/).map(f => f.trim()).filter(Boolean))],
      uyarilar: uyarilar(s, eslesti, kategori, ekler),
    };
  });
}
