// Root Kozmetik ürün listesi — pazar yeri / sosyal medya içerik şeması ve
// kozmetik iddia uyum kontrolü. Saf modül: hem sunucu hem istemci kullanır.
import { z } from "zod";

const PazarYeri = z.object({
  baslik: z.string(),
  aciklama: z.string(),
  ozellikler: z.array(z.string()),
});

export const UrunIcerik = z.object({
  trendyol: PazarYeri,
  hepsiburada: PazarYeri,
  sosyal: z.object({
    instagram: z.string(),
    facebook: z.string(),
    hashtagler: z.array(z.string()),
  }),
  // Şablon görsellerin üzerine yazılan kısa metinler
  gorsel: z.object({
    slogan: z.string(),
    maddeler: z.array(z.string()),
    // Trendyol 3. görsel: öne çıkan bileşenler (yalnızca INCI listesinden)
    bilesenler: z.array(z.object({ ad: z.string(), aciklama: z.string() })),
    // Trendyol 4. görsel: kullanım adımları
    kullanim: z.array(z.string()),
  }),
  // AI'ın kendi işaretlediği, insan kontrolü gereken noktalar
  uyumNotlari: z.array(z.string()),
});
export type UrunIcerik = z.infer<typeof UrunIcerik>;

export function bosIcerik(): UrunIcerik {
  const pazar = { baslik: "", aciklama: "", ozellikler: [] };
  return { trendyol: { ...pazar }, hepsiburada: { ...pazar }, sosyal: { instagram: "", facebook: "", hashtagler: [] }, gorsel: { slogan: "", maddeler: [], bilesenler: [], kullanim: [] }, uyumNotlari: [] };
}

/** DB'deki JSON'u eksik alanlara dayanıklı biçimde okur. */
export function icerikOku(raw: unknown): UrunIcerik {
  const base = bosIcerik();
  let value: unknown = raw;
  if (typeof raw === "string") { try { value = JSON.parse(raw); } catch { return base; } }
  if (!value || typeof value !== "object") return base;
  const v = value as Partial<UrunIcerik>;
  const str = (x: unknown) => (typeof x === "string" ? x : "");
  const arr = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === "string") : []);
  const pazar = (p: unknown) => {
    const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
    return { baslik: str(o.baslik), aciklama: str(o.aciklama), ozellikler: arr(o.ozellikler) };
  };
  const sosyal = (v.sosyal || {}) as Record<string, unknown>;
  const gorsel = (v.gorsel || {}) as Record<string, unknown>;
  return {
    trendyol: pazar(v.trendyol),
    hepsiburada: pazar(v.hepsiburada),
    sosyal: { instagram: str(sosyal.instagram), facebook: str(sosyal.facebook), hashtagler: arr(sosyal.hashtagler) },
    gorsel: {
      slogan: str(gorsel.slogan), maddeler: arr(gorsel.maddeler), kullanim: arr(gorsel.kullanim),
      bilesenler: (Array.isArray(gorsel.bilesenler) ? gorsel.bilesenler : [])
        .map(b => (b && typeof b === "object" ? b as Record<string, unknown> : {}))
        .map(b => ({ ad: str(b.ad), aciklama: str(b.aciklama) })).filter(b => b.ad),
    },
    uyumNotlari: arr(v.uyumNotlari),
  };
}

export type UrunTemel = { urunAdi: string; barkod: string; nominalMiktar: string; kisaOzellik: string };
/** AI'a verilen içindekiler satırı: INCI adı ve CosIng fonksiyonları */
export type IcindekiOzet = { inci: string; fonksiyonlar: string[] };

export const ICERIK_SISTEM_TALIMATI = `Sen Türkiye'de satılan kozmetik ürünler için pazar yeri ve sosyal medya metni yazan, kozmetik mevzuatını bilen bir uzmansın.

Uyman gereken kurallar (Kozmetik Yönetmeliği ve AB 655/2013 ortak iddia kriterleri: yasal uygunluk, doğruluk, kanıtlanabilirlik, dürüstlük, adillik, bilinçli karar):
- Kozmetik ürün yalnızca temizler, parfümler, görünümü değiştirir, korur, iyi durumda tutar veya vücut kokusunu düzeltir. Tıbbi/terapötik iddia YASAK: tedavi eder, iyileştirir, hastalık adı (akne tedavisi, egzama, sedef, mantar, enfeksiyon), ilaç, şifa, kortizon, iltihap giderir vb.
- Kalıcı/kesin sonuç vaadi YASAK: "kalıcı olarak", "%100 etkili", "garantili", "mucize", "yok eder", "tamamen giderir", "botoks etkisi".
- Verilmeyen bilgiyi UYDURMA: içerik maddesi, test sonucu, yüzde, klinik çalışma, dermatolog onayı, sertifika, organik/vegan/doğal oranı, menşe yalnızca kullanıcı verdiyse yazılabilir.
- Kanıt gerektiren iddialar (hipoalerjenik, dermatolojik test edilmiştir, "... içermez", organik, vegan) yalnızca kullanıcının verdiği bilgide açıkça geçiyorsa kullan ve uyumNotlari'na "kanıt dosyada olmalı" notu düş.
- İçindekiler (INCI) listesi verildiyse: bileşen adını yalnızca listede varsa an; etkisini CosIng fonksiyonuna uygun, kozmetik çerçevede anlat (ör. HUMECTANT → nem tutmaya yardımcı). Oran/yüzde yazma. Listede olmayan bir maddenin "içermediğini" iddia etme. Koruyucu, parfüm veya alerjen bileşenleri pazarlama vurgusu yapma.
- Rakip ürünleri kötüleme, yanıltıcı karşılaştırma yapma.
- Dil: akıcı, doğal Türkçe. Abartısız, satış odaklı ama dürüst.

Çıktı alanları:
- trendyol / hepsiburada: baslik (ürün adı + temel özellik + nominal miktar, 100 karakteri geçme), aciklama (2-4 kısa paragraf: ürün nedir, nasıl kullanılır gibi genel bilgi, kime uygun; uydurma bilgi yok), ozellikler (3-6 kısa madde). İki pazar yeri için metinler birbirinin kopyası olmasın.
- sosyal: instagram ve facebook gönderi metni (emoji ölçülü), hashtagler (# işaretli, 5-10 adet).
- gorsel: görsellerin üzerine basılacak metinler:
  · slogan (en fazla 6 kelime), maddeler (3 adet, her biri en fazla 4 kelime);
  · bilesenler: İçindekiler listesindeki bileşenlerden öne çıkan 3 tanesi (çözücü/koruyucu/parfüm değil). ad: yaygın Türkçe adı (ör. "Hyalüronik Asit"), aciklama: en fazla 6 kelimelik kozmetik işlevi. İçindekiler verilmediyse boş liste;
  · kullanim: 3 kısa kullanım adımı (her biri en fazla 8 kelime). Kullanıcı kullanım bilgisi verdiyse ona dayan; vermediyse ürün tipine uygun genel uygulama adımları yaz, sonuç vaat etme.
- uyumNotlari: metinlerde insan kontrolü gerektiren noktalar (kanıt gerektiren iddia, belirsiz bilgi vb.). Yoksa boş liste.`;

export function icerikKullaniciMesaji(u: UrunTemel, icindekiler: IcindekiOzet[] = []): string {
  return [
    `Ürün adı: ${u.urunAdi}`,
    `Nominal miktar: ${u.nominalMiktar || "belirtilmedi"}`,
    `Barkod: ${u.barkod || "belirtilmedi"}`,
    `Kısa özellik (yalnızca bu bilgilere dayan):\n${u.kisaOzellik || "belirtilmedi"}`,
    `İçindekiler (INCI, miktara göre azalan; parantez içinde CosIng fonksiyonu):\n${
      icindekiler.length ? icindekiler.map(i => `- ${i.inci}${i.fonksiyonlar.length ? ` (${i.fonksiyonlar.join(", ")})` : ""}`).join("\n") : "belirtilmedi"}`,
  ].join("\n");
}

// ── Kozmetik iddia uyum kontrolü ─────────────────────────────────────────────
// AI çıktısı ve elle girilen metin her kayıtta buradan geçer. Engellemez; uyarır.
type Kural = { desen: RegExp; seviye: "yasak" | "kanit"; mesaj: string };

// JS'de \b ve \w yalnızca ASCII'dir (ş, ı, ğ kelime sınırı sayılmaz). Kurallar
// okunaklı kalsın diye \b/\w ile yazılır, burada Unicode karşılıklarına çevrilir.
const HARF = "[\\p{L}\\p{N}_]";
const SINIR = `(?:(?<!${HARF})(?=${HARF})|(?<=${HARF})(?!${HARF}))`;
const r = (re: RegExp) => new RegExp(re.source.replace(/\\b/g, SINIR).replace(/\\w/g, HARF), "u");

const KURALLAR: Kural[] = [
  { desen: r(/\btedavi\w*/), seviye: "yasak", mesaj: "Tedavi iddiası kozmetikte kullanılamaz." },
  { desen: r(/\biyileştir\w*|\biyileşme\w*/), seviye: "yasak", mesaj: "İyileştirme iddiası tıbbi iddiadır." },
  { desen: r(/\bşifa\w*|\bilaç\w*|\bkortizon\w*|\bantibiyotik\w*/), seviye: "yasak", mesaj: "İlaç/şifa çağrışımı kullanılamaz." },
  { desen: r(/\b(egzama|sedef|mantar|enfeksiyon|iltihap|dermatit|rozasea|hastalık)\w*/), seviye: "yasak", mesaj: "Hastalık adı ile iddia kurulamaz." },
  { desen: r(/\bkalıcı\s+olarak\b|\bkalıcı\s+çözüm\w*/), seviye: "yasak", mesaj: "Kalıcı sonuç vaadi yanıltıcıdır." },
  { desen: r(/%\s*100\s*(etkili|sonuç|garanti)|\bgaranti\w*/), seviye: "yasak", mesaj: "Kesin sonuç/garanti vaadi kullanılamaz." },
  { desen: r(/\bmucize\w*|\bsihirli\b/), seviye: "yasak", mesaj: "Abartılı (mucize) ifade yanıltıcıdır." },
  { desen: r(/\byok\s+eder\w*|\btamamen\s+gider\w*|\bsonsuza\b/), seviye: "yasak", mesaj: "Tamamen yok etme iddiası yanıltıcıdır." },
  { desen: r(/\bbotoks\w*|\bfiller\b|\bdolgu\s+etkisi\b/), seviye: "yasak", mesaj: "Medikal işlem çağrışımı kullanılamaz." },
  { desen: r(/\b(zayıflat|incelt|kilo\s+ver|yağ\s+yak)\w*/), seviye: "yasak", mesaj: "Zayıflama iddiası kozmetik iddia değildir." },
  { desen: r(/\bsaç\s+dökülmesini\s+(durdur|önle|bitir)\w*/), seviye: "yasak", mesaj: "Saç dökülmesini durdurma tıbbi iddiadır." },
  { desen: r(/\bhipoalerjenik\b|\balerji\s+yapmaz\b/), seviye: "kanit", mesaj: "Hipoalerjenik iddiası test kanıtı gerektirir." },
  { desen: r(/\bdermatoloj\w*\s+(olarak\s+)?(test|onay)\w*|\bdermatolog\w*\s+(öner|onay)\w*|\bdoktor\w*\s+(öner|onay)\w*/), seviye: "kanit", mesaj: "Dermatolog/test iddiası belge gerektirir." },
  { desen: r(/\bklinik\w*\s+(olarak\s+)?(kanıt|test|çalışma)\w*/), seviye: "kanit", mesaj: "Klinik iddia çalışma raporu gerektirir." },
  { desen: r(/\b\w+\s+içermez\b|\b\w+[- ]free\b/), seviye: "kanit", mesaj: "\"... içermez\" iddiası kanıt gerektirir; yasaklı maddeler için kullanılamaz." },
  { desen: r(/\borganik\b|\bvegan\b|%\s*100\s*doğal|\btamamen\s+doğal\b/), seviye: "kanit", mesaj: "Organik/vegan/doğal iddiası sertifika veya formül kanıtı gerektirir." },
  { desen: r(/\bfda\b|\bonaylı\b/), seviye: "kanit", mesaj: "Onay iddiası belge gerektirir." },
  { desen: r(/\bantibakteriyel\b|\bmikrop\w*\s+öldür\w*|\bdezenfekte\w*/), seviye: "kanit", mesaj: "Antibakteriyel/dezenfekte iddiası biyosidal kapsama girebilir." },
];

export type UyumUyarisi = { alan: string; ifade: string; seviye: "yasak" | "kanit"; mesaj: string };

export function icerikMetinleri(i: UrunIcerik): { alan: string; metin: string }[] {
  return [
    { alan: "Trendyol başlık", metin: i.trendyol.baslik },
    { alan: "Trendyol açıklama", metin: i.trendyol.aciklama },
    { alan: "Trendyol özellikler", metin: i.trendyol.ozellikler.join("\n") },
    { alan: "Hepsiburada başlık", metin: i.hepsiburada.baslik },
    { alan: "Hepsiburada açıklama", metin: i.hepsiburada.aciklama },
    { alan: "Hepsiburada özellikler", metin: i.hepsiburada.ozellikler.join("\n") },
    { alan: "Instagram", metin: i.sosyal.instagram },
    { alan: "Facebook", metin: i.sosyal.facebook },
    { alan: "Görsel metinleri", metin: [i.gorsel.slogan, ...i.gorsel.maddeler, ...i.gorsel.bilesenler.map(b => `${b.ad} ${b.aciklama}`), ...i.gorsel.kullanim].join("\n") },
  ];
}

export function uyumKontrol(metinler: { alan: string; metin: string }[]): UyumUyarisi[] {
  const out: UyumUyarisi[] = [];
  for (const { alan, metin } of metinler) {
    if (!metin) continue;
    // Türkçe büyük/küçük harf (İ/ı) için önce tr-TR küçük harfe çevrilir.
    const kucuk = metin.toLocaleLowerCase("tr-TR");
    for (const k of KURALLAR) {
      const m = kucuk.match(k.desen);
      if (m) out.push({ alan, ifade: m[0], seviye: k.seviye, mesaj: k.mesaj });
    }
  }
  return out;
}

// ── İçindekiler (formül) ────────────────────────────────────────────────────
export type IcindekiSatir = { inci: string; miktar: number | null };

export type IcindekiEk = { num: string; ek: string; madde: string; urunTipi: string; maks: string; diger: string; etiket: string };
export type IcindekiUyari = { seviye: "yasak" | "kanit" | "bilgi"; mesaj: string };
export type IcindekiAnaliz = IcindekiSatir & {
  eslesti: boolean; inciAdi: string; fonksiyonlar: string[]; kategori: string; ekler: IcindekiEk[]; uyarilar: IcindekiUyari[];
};

export function miktarOku(raw: string): number | null {
  const s = raw.replace(",", ".").replace(/[%<>≤≥\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

/**
 * Etiket / kutu arkasındaki INCI metnini okur (oransız, etiketteki sırayla):
 * "Ingredients: Aqua, Glycerin, ... [+/- CI 77891, CI 77491]." — satır sonları,
 * "İçindekiler:" başlığı, köşeli/normal parantezli "+/-" ve "may contain" grupları desteklenir.
 */
export function etiketOku(metin: string): IcindekiSatir[] {
  const govde = metin
    .replace(/^\s*(ingredients|İçindekiler|içindekiler|composition|bileşenler)\s*[:：]/iu, "")
    .replace(/\r?\n/g, " ")
    // "Aqua (Water)" gibi açıklama parantezleri atılır; "(+/- CI ...)" grupları liste olarak kalır
    .replace(/\(([^()]*)\)/g, (_m, ic: string) => (/^\s*(\+\s*\/\s*-|±|may\s+contain|içerebilir)/i.test(ic) ? `,${ic},` : ""))
    .replace(/[[\]]/g, ",")
    .replace(/\+\s*\/\s*-|±|may\s+contain|içerebilir/gi, ",");
  return govde.split(/[,;]/)
    .map(s => s.replace(/\s+/g, " ").replace(/^[\s.*•:：-]+|[\s.*:]+$/g, "").trim())
    .filter(s => s.length > 1)
    .map(inci => ({ inci, miktar: null }));
}

/**
 * Yapıştırılan formülü okur. Desteklenen biçimler (Formül Kontrol ile aynı):
 *  "INCI<TAB>oran", "INCI;oran", "INCI   oran", "INCI 0,5 %" — her satıra bir bileşen.
 *  Oran içermeyen virgüllü metin etiket listesi olarak okunur (etiketOku).
 */
export function formulOku(metin: string): IcindekiSatir[] {
  const satirlar = metin.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const oranli = satirlar.some(s => /\t|;\s*[\d.,]+\s*%?\s*$|\s{2,}[\d.,]+\s*%?\s*$|\d\s*%\s*$/.test(s));
  if (!oranli && satirlar.some(s => s.includes(","))) return etiketOku(metin);
  return satirlar.map(s => {
    const m = s.match(/^(.*?)(?:\t+|;|\s{2,}|\s+(?=[\d.,<>]+\s*%?$))\s*([\d.,<>≤≥]+)\s*%?\s*$/);
    // "CI 77891" gibi sayıyla biten adlarda sayı geçerli bir oran değilse ad bütün kalır
    const miktar = m ? miktarOku(m[2]) : null;
    return m && miktar != null ? { inci: m[1].trim(), miktar } : { inci: s, miktar: null };
  }).filter(r => r.inci);
}

/** Etiket / pazar yeri için INCI listesi: miktara göre azalan (miktarı olmayanlar sonda, giriş sırasıyla). */
export function inciListesi(satirlar: { inci: string; inciAdi?: string; miktar: number | null }[]): string {
  return satirlar
    .map((s, i) => ({ ad: (s.inciAdi || s.inci).trim().toUpperCase(), miktar: s.miktar, i }))
    .filter(s => s.ad)
    .sort((a, b) => (b.miktar ?? -1) - (a.miktar ?? -1) || a.i - b.i)
    .map(s => s.ad)
    .join(", ");
}
