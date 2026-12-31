// KYS dokümanlarında soru arama. Yanıt üretmez, uydurmaz: en uygun bölümü bulur ve aynen okur.
// Bulduğu bölümlerden cümle kurmak dokumanCevap.ts'in işidir.
import { htmlToPlainText } from "@/lib/htmlSanitize";
import type { Duygu } from "./diyalog";
import { katla } from "./komut";

export type Bolum = { baslik: string; /** Üst başlıklar; "Suda Çözünen Ürünler" tek başına neyin analizi belli olmaz */ ust: string; cumleler: string[] };
export type Dokuman = { id: number; kod: string; baslik: string; yayinda: boolean; bolumler: Bolum[] };
/** Okumanın kaldığı yer; "devam et" buradan sürer */
export type Okuma = { dokuman: number; /** Okumaya başlanan bölüm; alt bölümleri bitince durulur */ kok: number; bolum: number; cumle: number };
export type Kaynak = { id: number; kod: string; baslik: string; bolum: string; yayinda: boolean };
/** İki doküman eşit uydu: "hangisi?" sorusunun yanıtı beklenir */
export type Secim = { soru: string; secenekler: number[] };
/** acik: dokümandan söz ediyor. kod: yalnızca doküman koduna benziyor, stok kodu da olabilir. olasi: soru soruyor; güçlü eşleşme yoksa sohbettir. */
export type SozTuru = "acik" | "kod" | "olasi";
export type DokumanIstegi = { metin: string; tur: SozTuru | null; okuma?: Okuma; secim?: Secim; /** Az önce yanıtlanan yer: "peki kaç gram" sorusu onunla ilgili olabilir */ onceki?: Okuma };
export type Yer = { dokuman: Dokuman; bolum: number; cumle: number };
/** Yanıtı kurmaya yarayan yerler, en uygunu başta */
export type Bulgu = { soru: string; yerler: Yer[] };
export type DokumanYaniti = { mesaj: string; duygu: Duygu; kaynak?: Kaynak; okuma?: Okuma; secim?: Secim; /** Sunucuda kalır, istemciye gönderilmez */ bulgu?: Bulgu };

/** Tek seferde sesli okunacak uzunluk (karakter) */
const AZAMI_OKUMA = 280;

// ── Bölümlere ayırma ────────────────────────────────────────────────────────

const ETIKET_SONU = /<\/(?:p|div|li|tr|h[1-6])>|<br\s*\/?>/gi;
// Yeni dokümana konan boş taslak metinleri (lib/kysDokumanStore.ts)
const SABLON = /^(Bu dokümanın amacını|Dokümanın kapsadığı faaliyetleri|İlgili görev ve sorumlulukları|Uygulama adımlarını|Bu dokümanla ilişkili form)/;

const duzMetin = (html: string) => htmlToPlainText(html.replace(/&(nbsp|amp);/gi, m => m.toLowerCase()));

/** Tablo satırı tek cümle olur: "Tedarikçi değerlendirme kayıtları, En az 5 yıl" */
const satirMetni = (tr: string) => `\n${tr.split(/<\/t[dh]>/i).filter(duzMetin).map(h => h.replace(/<[^>]*>/g, " ").trim()).join(", ")}\n`;

/** Üst simge sözle yazılır: "10<sup>5</sup>" yalın bırakılırsa "10 5" diye okunur. Sözcük içi biçimlendirme sözcüğü bölmez. */
const satirIciniSadelestir = (html: string) => html.replace(/<\/?(?:strong|b|em|i|u|s|span|a|sub|font|mark)\b[^>]*>/gi, "")
  .replace(/<sup\b[^>]*>([^<]*)<\/sup>(\s*C\b)?/gi, (_, ic: string, derece = "") => {
    const us = /^([-−–+]?)(\d+)$/.exec(duzMetin(ic));
    if (/^\s*[oº]\s*$/i.test(ic) || (derece && us?.[2] === "0")) return `°${derece.trim()}`;
    return us ? ` üzeri ${us[1] && us[1] !== "+" ? "eksi " : ""}${us[2]} ${derece}` : ` ${ic} ${derece}`;
  });

/** Sesli okumada bölünemeyecek kadar uzun cümleyi virgül ya da boşluktan keser. */
function uzunuBol(cumle: string): string[] {
  if (cumle.length <= AZAMI_OKUMA) return [cumle];
  const bas = cumle.slice(0, AZAMI_OKUMA), kes = Math.max(bas.lastIndexOf(", "), bas.lastIndexOf("; "));
  const yer = kes > 80 ? kes + 1 : bas.lastIndexOf(" ") > 0 ? bas.lastIndexOf(" ") : AZAMI_OKUMA;
  return [cumle.slice(0, yer).trim(), ...uzunuBol(cumle.slice(yer).trim())];
}

function cumleler(html: string): string[] {
  return html.replace(/\s+/g, " ").replace(/<tr\b.*?(?:<\/tr>|$)/gi, satirMetni).replace(ETIKET_SONU, "\n").split("\n")
    .flatMap(satir => duzMetin(satir).split(/(?<=[a-zçğıöşü0-9)”"][.!?;])\s+(?=[A-ZÇĞİÖŞÜ“"])/))
    .map(c => c.trim()).filter(c => /[\p{L}\d]/u.test(c) && !SABLON.test(c)).flatMap(uzunuBol);
}

/** Başlık etiketlerinden böler; metni olmayan başlık yalnızca alt bölümlerin üst başlığı olur. */
export function bolumlere(html: string): Bolum[] {
  const sade = satirIciniSadelestir(html.replace(/<(style|script|svg)\b[\s\S]*?(?:<\/\1>|$)/gi, " ").replace(/<img\b[^>]*>/gi, " "));
  const [giris, ...kalan] = sade.split(/<h(?=[1-6]\b)/i);
  const ustler: string[] = [];
  const bolumler = kalan.map(parca => {
    const duzey = Number(parca[0]), son = parca.search(/<\/h[1-6]>/i);
    const baslik = duzMetin(parca.slice(parca.indexOf(">") + 1, son < 0 ? undefined : son));
    ustler.length = duzey - 1;
    const ust = ustler.filter(Boolean).join(" ");
    ustler[duzey - 1] = baslik;
    return { baslik, ust, cumleler: son < 0 ? [] : cumleler(parca.slice(son)) };
  });
  return [{ baslik: "", ust: "", cumleler: cumleler(giris) }, ...bolumler].filter(b => b.cumleler.length);
}

// ── Sözcük kökleri ──────────────────────────────────────────────────────────

const DOLGU = new Set(("ve ile icin icinde bir bu su o da de ki mi mu ne nasil nedir neler nelerdir neye nelere neden nicin boyle oyle kac kaci kacta kim kimler kimin kime hangi hangisi hangileri nerede nereye nereden "
  + "zaman kadar gibi olan olarak oldu var yok en cok daha sonra once acaba lutfen bana bize beni biz ben sen sence gore ilgili hakkinda konusunda diye yaziyor yazar yazili yazmali der diyor gecer geciyor "
  + "lazim seklinde tarafindan veya ya miyim miyiz misin musun mudur midir bilgi ver verir siklikta siklikla suresi cikarsa cikinca kod kodu kodunu").split(" "));
const DOLGU_FIIL = /^(yapil|yapabil|edebil|olabil|yapiyor|yapma|yapar|yapac|edil|ediyor|eder|etme|olur|olma|olac|oluyor|olsun|gerek|anlat|soyle|goster|oku(?!m)|bulun)\w*$/;
// "Kaç gün" sorusunun yanıtı "3 ay" olabilir: ölçü sözcüğü aranmaz, birimi uyan sayının geçtiği cümle aranır.
const OLCULER: [soru: RegExp, yanit: RegExp][] = [
  [/\bkac derece\w*|\bsicakli[gk]i ne kadar|\bhangi sicaklik\w*/, /\d\s*[°º⁰o]\s*c|\d\s*derece/],
  [/\bkac (saniye|dakika|saat|gun|hafta|ay|yil)\w*|\b(yilda|ayda|haftada|gunde) kac( (kez|kere|defa))?|\bne siklik\w*|\b(suresi|omru) (ne kadar|kac)\w*|\bne kadar sure\w*/, /\d\s*('?[a-z]{1,3} )?(saniye|sn|dakika|dk|saat|gun|hafta|ay|yil)|\b(yilda|ayda|haftada|gunde|gunluk|haftalik|aylik|yillik|her gun)\b/],
  [/\bkac (gram|gr|mg|kg|kilo)\w*/, /\d\s*(g|gr|gram|mg|kg)\b/],
  [/\bkac (ml|mililitre|litre|mikrolitre)\w*/, /\d\s*(ml|l|lt|litre|ul)\b/],
  [/\bne kadar\w*|\bkac( (kez|kere|defa|adet|tane|kisi))?\b/, /\d/],
];
/** Kökü ayrı olan eş anlamlılar; anahtarlar kokler() çıktısıdır (ğ → k) */
const ES_ANLAM: Record<string, string[]> = { dekis: ["reviz"], temiz: ["yikan"], bertaraf: ["imha"], ates: ["yangi"], cevap: ["yanit"] };

/** ğ, k'nin yumuşamışıdır: "atığı" ile "atık" aynı köke insin. */
const sertlestir = (metin: string) => katla(metin.replace(/[ğĞ]/g, "k"));

/** "Tehlikesiz" ile "tehlikeli", "çözünmeyen" ile "çözünen" aynı köke inerse robot sorunun tersini okur. */
const OLUMSUZ_EK = /^(?:([a-z]{3,}?)s[iu]z|([a-z]{2,}?)m[ae](?:yan|yen|yacak|yecek|z|mis))/;

/** Türkçe ekler ilk beş harften sonra gelir: "numunelerinin" ve "numuneyi" aynı köke iner. */
export function kokler(metin: string): string[] {
  return (sertlestir(metin).match(/[a-z]+|\d+/g) ?? [])
    .filter(s => !DOLGU.has(s) && !DOLGU_FIIL.test(s))
    .map(s => {
      const olumsuz = OLUMSUZ_EK.exec(s);
      if (olumsuz) return `${(olumsuz[1] ?? olumsuz[2]).slice(0, 5)}~`;
      return /^olc(u|m)/.test(s) ? "olcum" : s.slice(0, 5);
    });
}

const ayniKok = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && !/[\d~]/.test(a + b) && (a.startsWith(b) || b.startsWith(a)));

// ── Arama ───────────────────────────────────────────────────────────────────

type Kayit = { dokuman: Dokuman; /** Okunacak bölümü olmayan form ve listelerde -1 */ bolum: number; govde: Map<string, number>; baslik: Set<string>; /** Üst başlıklar olmadan */ kendi: Set<string>; ad: Set<string>; /** Tür ve kod olmadan dokümanın adı */ konu: Set<string>; cumleler: Set<string>[]; uzunluk: number; onem: number };
export type Dizin = { dokumanlar: Dokuman[]; kayitlar: Kayit[]; agirlik: Map<string, number>; ortalama: number; enAgir: number };
type Aranan = { es: string[]; /** Olumsuzu ya da olumlusu: "tehlikeli" için "tehlikesiz" */ karsit: string; agirlik: number };
type Isabet = { dokuman: Dokuman; bolum: number; cumle: number; puan: number; /** Sorunun ağırlıkça ne kadarı karşılandı (0–1) */ oran: number; sozcuk: number; /** Bölümün ya da dokümanın adında geçiyor */ adda: boolean; /** Soruda dokümanlarda hiç geçmeyen sözcük var */ bilinmeyen: boolean };

/** Kaynakça ve kısaltmalar her sözcüğü içerir ama soruyu yanıtlamaz. */
const bolumOnemi = (baslik: string) => (/ILGILI|KAYNAK|KISALTMA/i.test(katla(baslik)) ? 0.5 : /AMAC|PRENSIP/i.test(katla(baslik)) ? 0.75 : 1);

export function dizinle(dokumanlar: Dokuman[]): Dizin {
  const kayitlar = dokumanlar.flatMap(dokuman => {
    const ad = new Set(kokler(`${dokuman.kod} ${dokuman.baslik}`)), konu = new Set(kokler(dokuman.baslik).filter(s => !/^(prose|talim|formu?|liste)$/.test(s)));
    const bos: Kayit = { dokuman, bolum: -1, govde: new Map(), baslik: new Set(), kendi: new Set(), ad, konu, cumleler: [], uzunluk: 0, onem: 0.35 };
    if (!dokuman.bolumler.length) return [bos];
    return dokuman.bolumler.map((b, bolum): Kayit => {
      const cumleKokleri = b.cumleler.map(kokler), sozcukler = cumleKokleri.flat(), govde = new Map<string, number>();
      for (const s of sozcukler) govde.set(s, (govde.get(s) ?? 0) + 1);
      return { ...bos, bolum, govde, baslik: new Set(kokler(`${b.ust} ${b.baslik}`)), kendi: new Set(kokler(b.baslik)), cumleler: cumleKokleri.map(c => new Set(c)), uzunluk: sozcukler.length, onem: bolumOnemi(b.baslik) };
    });
  });
  const gecen = new Map<string, number>();
  for (const k of kayitlar) for (const s of new Set([...k.govde.keys(), ...k.baslik, ...k.ad])) gecen.set(s, (gecen.get(s) ?? 0) + 1);
  const agir = (n: number) => Math.log(1 + (kayitlar.length - n + 0.5) / (n + 0.5));
  return {
    dokumanlar, kayitlar, enAgir: agir(0),
    agirlik: new Map([...gecen].map(([s, n]) => [s, agir(n)])),
    ortalama: kayitlar.reduce((t, k) => t + k.uzunluk, 0) / (kayitlar.length || 1),
  };
}

const topla = (liste: Aranan[]) => liste.reduce((t, a) => t + a.agirlik, 0);

/** Yanıtın cümlesi: ölçü sorusunda birimi uyan sayı, "nedir" sorusunda "Karar kuralı: …" tanımı aranır. */
function yanitCumlesi({ dokuman, bolum, baslik, cumleler: kokluler }: Kayit, aranan: Aranan[], soru: string): { cumle: number; oran: number; tam: boolean } {
  const metinler = dokuman.bolumler[bolum]?.cumleler ?? [], toplam = topla(aranan);
  const olcu = OLCULER.find(([kalip]) => kalip.test(soru))?.[1], tanim = /\b(nedir|ne demek)\b/.test(soru);
  const enIyi = (uygun: (metin: string) => boolean, baslikSayilir: boolean) => kokluler.reduce((iyi, sozcukler, cumle) => {
    const oran = topla(aranan.filter(a => a.es.some(e => sozcukler.has(e) || (baslikSayilir && baslik.has(e))))) / toplam;
    return oran > iyi.oran && uygun(metinler[cumle]) ? { cumle, oran } : iyi;
  }, { cumle: 0, oran: 0 });
  if (olcu) {
    const iyi = enIyi(m => olcu.test(katla(m.replace(/\b[A-Z]+\d[\d-]*/g, ""))), true);
    if (iyi.oran) return { ...iyi, tam: true };
  }
  if (tanim) {
    // "Karar Kuralı: …" tanımdır, "Müşteri Lehine Karar Kuralı: …" ise bir türünün tanımı.
    const uyum = metinler.map(m => { const ad = kokler(/^([^:]{2,70}):/.exec(m)?.[1] ?? ""); return aranan.every(a => a.es.some(e => ad.includes(e))) ? aranan.length / ad.length : 0; });
    const enUygun = Math.max(0, ...uyum);
    if (enUygun) return { cumle: uyum.indexOf(enUygun), oran: 3 * enUygun, tam: true };
  }
  return { ...enIyi(() => true, false), tam: false };
}

export function ara(dizin: Dizin, soru: string, yalniz?: Dokuman[]): Isabet[] {
  const katli = katla(soru), nasil = /\bnasil\b/.test(katli), kim = /\bkim(ler|in|e|i)?\b/.test(katli), adSorusu = /\b(form(u|un|unu|unun)?|liste\w*|kodu)\b/.test(katli);
  const sozcukler = kokler(OLCULER.reduce((m, [kalip]) => m.replace(kalip, " "), sertlestir(soru)));
  const aranan = [...new Set(sozcukler)].map((s): Aranan => {
    const es = [...dizin.agirlik.keys()].filter(k => [s, ...(ES_ANLAM[s] ?? [])].some(x => ayniKok(x, k)));
    return { es, karsit: s.endsWith("~") ? s.slice(0, -1) : `${s}~`, agirlik: es.length ? Math.min(...es.map(k => dizin.agirlik.get(k)!)) : dizin.enAgir };
  });
  const toplam = topla(aranan);
  if (!toplam) return [];
  return dizin.kayitlar.filter(k => !yalniz || yalniz.includes(k.dokuman)).map(kayit => {
    let puan = 0, adda = false;
    const karsilanan = aranan.filter(({ es, agirlik }) => {
      const kez = es.reduce((t, s) => t + (kayit.govde.get(s) ?? 0), 0), baslikta = es.some(s => kayit.baslik.has(s)), ad = es.some(s => kayit.ad.has(s));
      const siklik = (kez * 2.2) / (kez + 1.2 * (0.4 + 0.6 * kayit.uzunluk / dizin.ortalama));
      puan += agirlik * (siklik + (baslikta ? 1.6 : 0) + (ad ? 1.3 : 0));
      adda ||= baslikta || ad;
      return kez > 0 || baslikta || ad;
    });
    const oran = topla(karsilanan) / toplam;
    // Dokümanın adı sorunun kendisiyse ("yönetimin gözden geçirmesi") o doküman kastediliyordur.
    const uyum = (sozcuk: Set<string>) => [...sozcuk].filter(s => aranan.some(a => a.es.includes(s))).length / (sozcuk.size || 1);
    // Başlığı sorulanın tersini söyleyen bölüm, içinde sözcük geçse de yanıt değildir.
    const ters = aranan.some(a => {
      const gecer = (sozcuk: Set<string>) => a.es.some(s => sozcuk.has(s));
      return !gecer(kayit.kendi) && (kayit.kendi.has(a.karsit) || (kayit.baslik.has(a.karsit) && !gecer(kayit.baslik)));
    });
    const onem = (kayit.bolum < 0 && adSorusu ? 2 : kayit.onem) * (ters ? 0.15 : 1);
    return { kayit, oran, adda, sozcuk: karsilanan.length, bilinmeyen: aranan.some(a => !a.es.length), puan: puan * oran * oran * onem * (1 + 0.6 * uyum(kayit.konu)) * (1 + 0.5 * uyum(kayit.kendi)) * (kayit.dokuman.yayinda ? 1.1 : 1) };
  }).filter(i => i.puan > 0).sort((a, b) => b.puan - a.puan).slice(0, 40).map(({ kayit, puan, ...i }) => {
    const { dokuman, bolum } = kayit, y = yanitCumlesi(kayit, aranan, katli);
    const yontem = nasil && /UYGULAMA YONTEM|ANALIZI|YAPILIS|HAZIRLAN/i.test(katla(dokuman.bolumler[bolum]?.baslik ?? "").toUpperCase()) ? 1.25 : 1;
    // Yöntem baştan okunur; ölçü, tanım ve "kim" sorusunda doğrudan yanıtın geçtiği cümleye gidilir.
    return { ...i, dokuman, bolum, cumle: y.tam || (!nasil && y.oran >= (kim ? 0.4 : 0.8)) ? y.cumle : 0, puan: puan * yontem * (1 + (y.tam ? 1.2 : 0.4) * y.oran) };
  }).sort((a, b) => b.puan - a.puan);
}

/** "P 105", "K SOP 01" gibi doğrudan söylenen kod; uzun kod önce denenir (T105-01, T105'ten önce). */
export function kodluDokuman(dokumanlar: Dokuman[], soz: string): { dokuman: Dokuman; kalan: string } | null {
  const m = sertlestir(soz);
  for (const dokuman of [...dokumanlar].sort((a, b) => b.kod.length - a.kod.length)) {
    const parcalar = katla(dokuman.kod).match(/[a-z]+|\d+/g) ?? [];
    if (parcalar.length < 2) continue;
    const kalip = new RegExp(`(^|[^a-z0-9])${parcalar.map(p => (/\d/.test(p) ? `0*${Number(p)}` : p)).join("[^a-z0-9]*")}(?!\\d)('?[a-z]{1,4}\\b)?`);
    if (kalip.test(m)) return { dokuman, kalan: m.replace(kalip, " ") };
  }
  return null;
}

// ── Söz dokümanla mı ilgili? ────────────────────────────────────────────────

const ACIK = /\b(dokuman|prosedur|talimat|sartname)|\bsop|\bkys\b|\bform(u|un|unu|unda|unun|lar\w*)?\b/;
const KODU_ANDIRAN = /\b[ptfl]\W?\d{3}\b/;
const SORU = /\b(nasil|nedir|neler\w*|ne (demek|kadar|zaman|siklik\w*|ol\w*|yapilir|yapmali\w*|yapilmali|yazmali)|nere\w*|nicin|neden|kac\w*|kim(ler|in|e|i)?|hangi\w*|var mi|m[iu](dir|yiz|yim)?)\b/;
// Dokümanlarda geçen sözcüklerle sorulan ama robota sorulan sorular
const SOHBET = /\b(saat kac|hava (nasil|durum)|gunlerden|bugun ne|yarin|dun|aksam|adin|ismin|yasin|nasilsin|nasil (yani|gidiyor)|isler nasil|kac para|kac(a| tane)? kaldi)/;

export function dokumanSozu(metin: string): SozTuru | null {
  const m = katla(metin), soru = SORU.test(m) && !SOHBET.test(m);
  if (ACIK.test(m) || (soru && KODU_ANDIRAN.test(m))) return "acik";
  return KODU_ANDIRAN.test(m) ? "kod" : soru ? "olasi" : null;
}
/** "Devam edeyim mi?" ya da "Hangisi?" sorusunu geri çevirir. */
export const birakSozuMu = (metin: string) => /^\W*((tamam|hayir|yok)\W+)?(yeter(li)?|dur|bu kadar|gerek yok|iste(mem|miyorum)|kalsin|bosver|bos ver|sagol|sag ol|tesekkur\w*)( (tesekkur|sag ?ol)\w*)?\W*$/.test(katla(metin));
export const devamSozuMu = (metin: string) => /^\W*((evet|tamam|olur|hadi|peki|tabii?|lutfen)\W+)*(devam( (et|ed)\w*)?|(devamini|sonrasini|gerisini)( (oku|anlat)\w*)?|sonra(si|ki)?|((aynen|hepsini|tamamini|bolumu|onu|bunu)\W+)?oku(r|sana|yabilir(sin)?|yuver)?( bakalim)?)( (m[iu]s[iu]n|lutfen))*\W*$/.test(katla(metin));
/** "Okuyayım mı?" sorusuna "evet" yerine söylenenler; soru yokken bir anlam taşımazlar. */
export const olurSozuMu = (metin: string) => /^\W*((peki|tabii?|olur|hadi|lutfen|aynen|ki)\W*)+$/.test(katla(metin));

// ── Yanıt ───────────────────────────────────────────────────────────────────

/** Ses motoru "K.SOP.01"i noktalarıyla okumasın. */
export const kodOku = (kod: string) => kod.replace(/[.\-]+/g, " ");
export const kisalt = (ad: string, n = 60) => (ad.length <= n ? ad : ad.slice(0, n).replace(/[\s,]+\S*$/, ""));
export function bolumAdi(b: Bolum): string {
  const ad = b.baslik.replace(/^[\d.\s]+/, "").trim();
  return ad === ad.toLocaleUpperCase("tr") ? ad.charAt(0) + ad.slice(1).toLocaleLowerCase("tr") : ad;
}

export const kaynagi = (d: Dokuman, bolum: number): Kaynak => ({ id: d.id, kod: d.kod, baslik: d.baslik, bolum: d.bolumler[bolum]?.baslik ?? "", yayinda: d.yayinda });

/** Alt bölümlere geçerek okur: "3. Uygulama Yöntemleri" biter bitmez "3.1 Kullanılan Cihazlar" gelir. */
function oku(dokuman: Dokuman, { kok, bolum, cumle }: Omit<Okuma, "dokuman">, giris: string): DokumanYaniti {
  let metin = "", sira: { bolum: number; cumle: number } | null = { bolum, cumle };
  const { ust, baslik } = dokuman.bolumler[kok], altUst = `${ust} ${baslik}`.trim();
  const sonraki = (b: number, c: number) => {
    if (c < dokuman.bolumler[b].cumleler.length) return { bolum: b, cumle: c };
    const alt = dokuman.bolumler[b + 1];
    return alt && baslik && `${alt.ust} `.startsWith(`${altUst} `) ? { bolum: b + 1, cumle: 0 } : null;
  };
  while (sira) {
    const b = dokuman.bolumler[sira.bolum], c = b.cumleler[sira.cumle];
    const parca: string = `${sira.cumle === 0 && sira.bolum !== kok ? `${bolumAdi(b)}: ` : ""}${c}${/[.!?:;,]$/.test(c) ? "" : "."}`;
    if (metin && metin.length + parca.length > AZAMI_OKUMA) break;
    metin += `${metin && " "}${parca}`;
    sira = sonraki(sira.bolum, sira.cumle + 1);
  }
  return {
    mesaj: `${giris}${metin}${sira ? " Devam edeyim mi?" : ""}`, duygu: "notr",
    kaynak: kaynagi(dokuman, bolum),
    ...(sira && { okuma: { dokuman: dokuman.id, kok, ...sira } }),
  };
}

function bolumuOku(dokuman: Dokuman, bolum: number, cumle: number): DokumanYaniti {
  const kod = `${kodOku(dokuman.kod)}${dokuman.yayinda ? "," : ", henüz yayında değil."}`;
  const b = dokuman.bolumler[bolum];
  if (!b) return {
    mesaj: `${kod} ${kisalt(dokuman.baslik)}. İçinde okuyabileceğim metin yok, ekrandan açabilirsin.`, duygu: "notr",
    kaynak: kaynagi(dokuman, bolum),
  };
  return oku(dokuman, { kok: bolum, bolum, cumle }, `${kod} ${bolumAdi(b) ? `${kisalt(bolumAdi(b), 80)}: ` : ""}`);
}

const ILKI = /^\W*(bir|1|ilk(i|ini)?|(bir|1)\W?inci(si|sini|yi)?)( (olan|olani|numara|dokuman))?\W*$/;
const IKINCISI = /^\W*(iki|2|(iki|2)\W?nci(si|sini|yi)?|diger(i|ini)?|obur(u|unu)?|son(uncu)?(su|sunu)?)( (olan|olani|numara|dokuman))?\W*$/;

/** Sorulan dokümanlardan hangisi seçildi: "ikincisi" ya da adındaki sözcükler. Yeni bir soru seçim değildir. */
function secileni(dizin: Dizin, metin: string, secim: Secim): Dokuman | undefined {
  const secenekler = secim.secenekler.flatMap(id => dizin.dokumanlar.find(d => d.id === id) ?? []);
  const m = katla(metin), soylenen = kokler(metin);
  if (ILKI.test(m)) return secenekler[0];
  if (IKINCISI.test(m)) return secenekler[1];
  if (SORU.test(m)) return undefined;
  const puanlar = secenekler.map(d => { const ad = kokler(d.baslik); return soylenen.filter(s => ad.some(a => ayniKok(a, s))).length; });
  const enCok = Math.max(...puanlar);
  return enCok > 0 && enCok >= soylenen.length / 2 && puanlar.filter(p => p === enCok).length === 1 ? secenekler[puanlar.indexOf(enCok)] : undefined;
}

/** Önceki yanıtın dokümanı; kısa devam sorusunda aranacak yer bellidir. */
export function oncekiYerler(dizin: Dizin, metin: string, onceki: Okuma): Yer[] {
  const d = dizin.dokumanlar.find(x => x.id === onceki.dokuman);
  return d?.bolumler[onceki.kok] ? [{ dokuman: d, bolum: onceki.kok, cumle: 0 }, ...ara(dizin, metin, [d])] : [];
}

/** Uygun bölüm yoksa null döner, söz sohbete kalır. Dokümandan söz edildiyse bulunamadığı söylenir. */
export function dokumanYaniti(dizin: Dizin, { metin, tur, okuma, secim, onceki }: DokumanIstegi): DokumanYaniti | null {
  if (okuma) {
    const d = dizin.dokumanlar.find(x => x.id === okuma.dokuman);
    if (d?.bolumler[okuma.kok] && d.bolumler[okuma.bolum]?.cumleler[okuma.cumle]) return oku(d, okuma, "");
    return { mesaj: "Kaldığım yeri bulamadım, soruyu yeniden sorar mısın?", duygu: "soru" };
  }
  const acik = tur === "acik", kodlu = kodluDokuman(dizin.dokumanlar, metin) ?? (() => {
    const secilen = secim && secileni(dizin, metin, secim);
    return secilen ? { dokuman: secilen, kalan: "" } : null;
  })();
  if (kodlu) {
    // Yalnızca hangi doküman olduğu söylendiyse ilk sorulan soru geçerlidir.
    const soru = secim?.secenekler.includes(kodlu.dokuman.id) && !kokler(kodlu.kalan).length ? secim.soru : kodlu.kalan;
    const { dokuman, kalan } = kodlu, isabetler = ara(dizin, soru, [dokuman]), [ilk] = isabetler;
    // Yalnız kod söylendiyse sorulan bir şey yoktur, dokümanın başı okunur.
    const sorulu = soru !== kalan || /[a-z]{2,}/.test(kalan);
    const bulgu: Bulgu | null = sorulu && dokuman.bolumler.length ? { soru: soru === kalan ? metin : soru, yerler: [...isabetler, ...dokuman.bolumler.map((_, bolum) => ({ dokuman, bolum, cumle: 0 }))] } : null;
    return { ...bolumuOku(dokuman, ilk?.bolum ?? (dokuman.bolumler.length ? 0 : -1), ilk?.cumle ?? 0), ...(bulgu && { bulgu }) };
  }
  if (!tur || tur === "kod") return null;
  const tanim = /\b(nedir|ne demek)\b/.test(katla(metin));
  const isabetler = ara(dizin, metin).filter(i => (acik ? i.oran >= 0.45 : i.oran >= (i.adda && !i.bilinmeyen ? 0.45 : 0.6) && (i.sozcuk > 1 || i.adda || tanim)));
  const [ilk] = isabetler;
  if (!ilk) return acik ? { mesaj: "Dokümanlarda buna uygun bir bölüm bulamadım. Dokümanın adını ya da kodunu da söyler misin?", duygu: "uzgun" } : null;
  const rakip = isabetler.find(i => i.dokuman !== ilk.dokuman);
  if (rakip && rakip.puan >= ilk.puan * 0.93) return {
    mesaj: `İki dokümanda geçiyor: ${[ilk, rakip].map(i => `${kodOku(i.dokuman.kod)}, ${kisalt(i.dokuman.baslik)}`).join("; ya da ")}. Hangisi?`, duygu: "soru",
    secim: { soru: metin, secenekler: [ilk.dokuman.id, rakip.dokuman.id] },
  };
  const okunan = bolumuOku(ilk.dokuman, ilk.bolum, ilk.cumle);
  if (ilk.bolum < 0) return okunan;
  return { ...okunan, bulgu: { soru: metin, yerler: [ilk, ...(onceki ? oncekiYerler(dizin, metin, onceki).slice(0, 2) : []), ...isabetler.slice(1)] } };
}
