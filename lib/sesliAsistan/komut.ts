// Sesli stok komutlarını çözen saf (DB'siz) katman.
// Ses tanıma aynı kodu farklı yazabilir: "SF2", "sf 2", "es ef iki", "sefe 2".
// Bu yüzden kod, serbest metinden değil gerçek stok kodlarına karşı eşleştirilerek bulunur.
import { AD_KALIBI } from "./isim";

export type StokOzet = {
  id: number;
  kod: string;
  ad: string;
  barkod: string;
  birim: string;
  stokMiktari: number;
  kritikLimit: number;
};

export type Miktar = { deger: number; birim?: string };

export type Komut =
  | { tip: "miktar"; stok?: StokOzet; miktar: Miktar; kesin: boolean; /** Söze "hayır" ile başlandı */ itiraz: boolean; tanimsizBirim: boolean; belirsizSayi: boolean }
  | { tip: "stok"; stok: StokOzet }
  | { tip: "kodYok"; soylenen: string }
  /** Kod yok ama harfi yanlış ya da eksik duyulmuş olabilir; adaylar gerçek kodlardır */
  | { tip: "yakinKod"; soylenen: string; adaylar: StokOzet[]; miktar?: Miktar }
  /** Birimsiz, fiilsiz tek sayı: miktar da olabilir, harfi duyulmamış kod da */
  | { tip: "yalinSayi"; soylenen: string }
  /** belirli: cümlede kod ya da sayı da var; son işlem kastedilmemiş olabilir */
  | { tip: "geriAl"; belirli: boolean }
  | { tip: "evet" | "hayir" | "iptal" | "olumsuz" | "giris" | "coklu" | "ayrilamadi" | "bos" };

type Parca = { sayi: boolean; ham: string };
type Eslesme = { stok: StokOzet; bas: number; son: number; sonSayiBas: number; /** Kodun kaç ayrı sayıdan kurulduğu */ sayiAdedi: number };
type OkunanMiktar = Miktar & { bas: number; belirsiz: boolean; kelime: boolean; tanimsizBirim: boolean };

// ── Metin → parça ───────────────────────────────────────────────────────────

/** Türkçe küçük harf + aksansız biçim: "KÜL" → "kul", "Çıkış" → "cikis". */
export function katla(metin: string): string {
  return metin
    .replace(/[µμ]/g, "mikro")
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i");
}

const kodAnahtari = (kod: string) => katla(kod).replace(/[^a-z0-9]/g, "");

function parcala(metin: string): Parca[] {
  const sade = katla(metin)
    .replace(/['’`][a-z]+/g, " ") // ekler: SF2'den, 3'ü
    .replace(/([a-z]\d+),(\d)/g, "$1 $2"); // "SF2,3 tane" → SF2 ve 3; ondalık değil
  return (sade.match(/\d+(?:[.,]\d+)*|[a-z]+/g) ?? []).filter(ham => !AD_KALIBI.test(ham)).map(ham => ({ sayi: /^\d/.test(ham), ham: eksizSayi(ham) }));
}

// ── Sayılar ─────────────────────────────────────────────────────────────────

const BIRLER: Record<string, number> = { bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9 };
const ONLAR: Record<string, number> = { on: 10, yirmi: 20, otuz: 30, kirk: 40, elli: 50, altmis: 60, yetmis: 70, seksen: 80, doksan: 90 };
const sayiKelimesiMi = (k: string) => k in BIRLER || k in ONLAR || ["sifir", "yuz", "bin", "yarim", "ceyrek"].includes(k);
/** "on beşten" → "on beş". "ondan", "yüzden", "birden" başka anlama geldiği için olduğu gibi kalır. */
function eksizSayi(ham: string): string {
  const kok = ham.replace(/[dt][ea]n$/, "");
  return kok !== ham && sayiKelimesiMi(kok) && !["on", "yuz", "bir"].includes(kok) ? kok : ham;
}

/** i. parçadan başlayan, dilbilgisine uygun her tam sayı öbeği (kısadan uzuna). */
function tamSayilar(p: Parca[], i: number, sinir = p.length): { deger: number; son: number }[] {
  const bulunan: { deger: number; son: number }[] = [];
  let binler = 0, grup = 0, basamak = Infinity, binGecti = false;
  for (let j = i; j < sinir; j++) {
    const k = p[j].ham;
    if (k === "sifir" && j === i) return [{ deger: 0, son: j + 1 }];
    if (k in BIRLER && basamak > 1) { grup += BIRLER[k]; basamak = 1; }
    else if (k in ONLAR && basamak > 10) { grup += ONLAR[k]; basamak = 10; }
    else if (k === "yuz" && basamak === Infinity) { grup = 100; basamak = 100; }
    else if (k === "yuz" && basamak === 1 && grup > 1 && grup < 10) { grup *= 100; basamak = 100; }
    else if (k === "bin" && !binGecti) { binler = (grup || 1) * 1000; grup = 0; basamak = Infinity; binGecti = true; }
    else break;
    bulunan.push({ deger: binler + grup, son: j + 1 });
  }
  return bulunan;
}

/** "1.500" binlik mi ondalık mı belli değildir; belirsiz işaretlenir ve onaya düşer. */
function rakamDegeri(ham: string): { deger: number; belirsiz: boolean } | null {
  if (/^\d+$/.test(ham)) return { deger: Number(ham), belirsiz: false };
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(ham)) return { deger: Number(ham.replace(/\./g, "")), belirsiz: true };
  if (/^\d+[.,]\d+$/.test(ham)) return { deger: Number(ham.replace(",", ".")), belirsiz: false };
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(ham)) return { deger: Number(ham.replace(/\./g, "").replace(",", ".")), belirsiz: false };
  return null;
}

function ondalikOku(p: Parca[], i: number, sinir: number): { haneler: string; son: number } | null {
  let haneler = "", j = i;
  while (j < sinir && p[j].ham === "sifir") { haneler += "0"; j++; }
  if (j < sinir && /^\d+$/.test(p[j].ham)) return { haneler: haneler + p[j].ham, son: j + 1 };
  const sayi = tamSayilar(p, j, sinir).at(-1);
  if (sayi) return { haneler: haneler + sayi.deger, son: sayi.son };
  return haneler ? { haneler, son: j } : null;
}

function sayiOku(p: Parca[], i: number, sinir: number): { deger: number; son: number; belirsiz: boolean; kelime: boolean } | null {
  const ilk = p[i];
  if (ilk.ham === "yarim") return { deger: 0.5, son: i + 1, belirsiz: false, kelime: true };
  if (ilk.ham === "ceyrek") return { deger: 0.25, son: i + 1, belirsiz: false, kelime: true };

  let deger: number, son: number, belirsiz = false;
  if (ilk.sayi) {
    const okunan = rakamDegeri(ilk.ham);
    if (!okunan) return null;
    ({ deger, belirsiz } = okunan);
    son = i + 1;
    if (son < sinir && p[son].ham === "bin") { deger *= 1000; son++; }
  } else {
    const okunan = tamSayilar(p, i, sinir).at(-1);
    if (!okunan) return null;
    ({ deger, son } = okunan);
  }
  if (son < sinir && p[son].ham === "bucuk") return { deger: deger + 0.5, son: son + 1, belirsiz, kelime: !ilk.sayi };
  if (son < sinir && ["virgul", "nokta"].includes(p[son].ham)) {
    const ondalik = ondalikOku(p, son + 1, sinir);
    if (ondalik) return { deger: Number(`${deger}.${ondalik.haneler}`), son: ondalik.son, belirsiz, kelime: !ilk.sayi };
  }
  return { deger, son, belirsiz, kelime: !ilk.sayi };
}

// ── Birimler ────────────────────────────────────────────────────────────────

const BIRIM_KALIPLARI: [RegExp, string][] = [
  [/^(adet|adedi?|tane)/, "adet"],
  [/^(mikrogram|mikrog)/, "ug"], [/^(mikrolitre|mikrol)/, "ul"],
  [/^(miligram|mg$)/, "mg"], [/^(mililitre|ml$|cc$)/, "ml"],
  [/^(kilo|kg$)/, "kg"], [/^(gram|gr?$)/, "g"],
  [/^(litre|lt?$)/, "l"], [/^kutu/, "kutu"], [/^paket/, "paket"],
];
// [boyut, temel birime çarpan] — yalnızca aynı boyuttaki birimler birbirine çevrilir.
const OLCEK: Record<string, [string, number]> = {
  ug: ["kutle", 1e-6], mg: ["kutle", 1e-3], g: ["kutle", 1], kg: ["kutle", 1e3],
  ul: ["hacim", 1e-6], ml: ["hacim", 1e-3], l: ["hacim", 1],
};
const BIRIM_ADI: Record<string, string> = { adet: "adet", ug: "mikrogram", mg: "miligram", g: "gram", kg: "kilogram", ul: "mikrolitre", ml: "mililitre", l: "litre", kutu: "kutu", paket: "paket" };

const kelimeBirimi = (kelime: string) => BIRIM_KALIPLARI.find(([kalip]) => kalip.test(kelime))?.[1];
/** Stok kartındaki "Gram", "ML", "Litre" gibi farklı yazımları tek koda indirger. */
export const birimKodu = (birim: string) => kelimeBirimi(katla(birim).trim()) ?? katla(birim).trim();
export const birimAdi = (birim: string) => BIRIM_ADI[birimKodu(birim)] ?? birim;

function birimOku(p: Parca[], i: number, sinir: number): { birim: string; son: number } | null {
  if (i >= sinir || p[i].sayi) return null;
  if (["mili", "mikro"].includes(p[i].ham) && i + 1 < sinir) {
    const birlesik = kelimeBirimi(p[i].ham + p[i + 1].ham);
    if (birlesik) return { birim: birlesik, son: i + 2 };
  }
  const birim = kelimeBirimi(p[i].ham);
  return birim ? { birim, son: i + 1 } : null;
}

/** Söylenen miktarı stok kartının birimine çevirir; birimler bağdaşmıyorsa null. */
export function birimCevir(deger: number, birim: string | undefined, stokBirimi: string): number | null {
  const hedef = birimKodu(stokBirimi);
  const yuvarla = (n: number) => Math.round(n * 1e4) / 1e4; // DECIMAL(18,4)
  if (!birim || birim === hedef) return yuvarla(deger);
  const a = OLCEK[birim], b = OLCEK[hedef];
  return a && b && a[0] === b[0] ? yuvarla((deger * a[1]) / b[1]) : null;
}

// ── Niyet sözcükleri ────────────────────────────────────────────────────────

const DUS_FIILI = /^(al(d|iyor|mis|in(d|di)?$|$)|tart(?!m[ae])|kullan(?!m[ae])|harca(?!ma)|dus(?!m[ae]|un|uk)|cikar(?!ma)|cikis|cikt|eksil(?!me)|sarf|cek(ti|iyor))/;
// almadım, alamadım, alınmadı, almıyorum, düşülmesin, sarf etmedim, çıkış yapma…
const OLUMSUZ_FIIL = /^(al|tart|kullan|harca|dus|cikar|eksilt|cek|et|yap)(in|il|ul|ur)*[ae]?(m[ae](d|y|z|s|m|$)|m[iu]y)/;
const OLUMSUZ_SOZ = /^(degil|yok|yanlis|olmaz)$/;
const GIRIS_FIILI = /^(ekle|koy|geld|getir|giris|doldur|birakt|artir|artti)/;
// "satın aldım", "teslim aldım": "aldım" geçse de stoktan düşüm değildir.
const GIRIS_SOZU = /^(geri|iade|satin|teslim|siparis|stoga)$/;
// Henüz olmamış iş: alacağım, kullanırsak, aldıysam
const GELECEK = /(acag|eceg|acak|ecek|[aeiu]rs[ae]|d[iu]ys[ae])/;
// "SF2 sadece 3 tane", "SF2 stok 3 tane": fiil yoksa düşüm değil, durum bildirimi olabilir.
const DURUM_SOZU = /^(sto[kg].*|sadece|toplam|daha|simdi)$/;
const SORU = /^(kac|var|kald|kalmis|m[iu](yim|yiz|sin)?$|nekadar)/;
const EVET = /^(evet|dogru|onay|onayla|onayliyorum|aynen|olur|tamam)$/;
const HAYIR = /^(hayir|yok|degil|yanlis|olmaz)$/;
const IPTAL = /\b(iptal|vazgec|bos ?ver)/;
// "evet" yanında yalnızca bunlar geçebilir; "tamam ne kadar" onay sayılmaz.
const ONAY_DOLGUSU = new Set("dus dusur dusebilirsin lutfen robot asistan tabi tabii hemen".split(" "));
const DOLGU = new Set("den dan ten tan nden ndan de da te ta kodlu kod kodu kodundan numarali stok stoktan stogu stogundan urun urunden malzeme malzemeden bundan sundan ondan bunu sunu onu bu su o ben biz lutfen robot asistan merhaba selam hey simdi bugun demin az once daha toplam sadece ve ettim ettik yaptim tane ne kadar tire cizgi eksi nokta".split(" "));

const bilinen = (k: string) =>
  DOLGU.has(k) || DUS_FIILI.test(k) || SORU.test(k) || EVET.test(k) || HAYIR.test(k) || GELECEK.test(k) || Boolean(kelimeBirimi(k));

// ── Kod eşleştirme ──────────────────────────────────────────────────────────

// "bi" bilerek yok: konuşmada "bir" demek.
const HARF_ADLARI: Record<string, string> = {
  a: "a", be: "b", ce: "c", si: "c", de: "d", di: "d", e: "e", ef: "f", fe: "f", ge: "g", he: "h", ha: "h", i: "i", je: "j", ke: "k", ka: "k",
  el: "l", le: "l", em: "m", me: "m", en: "n", ne: "n", o: "o", pe: "p", pi: "p", ku: "q", kyu: "q", ar: "r", re: "r", er: "r", es: "s", se: "s",
  te: "t", ti: "t", u: "u", ve: "v", vi: "v", iks: "x", ye: "y", ze: "z", zet: "z",
};

// Harfler benzer duyulduğundan ("be", "de", "e") şehirle de söylenebilir: "Sinop Fatsa 15" → SF15.
// Her harfin ilk şehri, robotun örnek olarak söylediğidir.
const SEHIRLER: Record<string, string> = {
  a: "Adana Ankara Antalya", b: "Bolu Bursa Balıkesir", c: "Ceyhan Çanakkale Çorum", d: "Denizli Diyarbakır", e: "Edirne Erzurum Eskişehir", f: "Fatsa Fethiye",
  g: "Giresun Gaziantep", h: "Hatay", i: "İzmir Isparta İstanbul", j: "Jandarma", k: "Kars Kayseri Konya", l: "Lüleburgaz", m: "Malatya Manisa Mersin", n: "Niğde Nevşehir",
  o: "Ordu Osmaniye", p: "Polatlı", r: "Rize", s: "Sinop Samsun Sivas", t: "Tokat Trabzon", u: "Urfa Uşak", v: "Van", y: "Yozgat Yalova", z: "Zonguldak",
};
const SEHIR_HARFI = new Map(Object.entries(SEHIRLER).flatMap(([harf, adlar]) => adlar.split(" ").map(ad => [katla(ad), harf] as const)));

/** "SF15" → "Sinop Fatsa 15"; harfle başlamayan kodlarda boş döner. */
export function sehirle(kod: string): string {
  const m = /^([a-z]+)(\d.*)$/.exec(kodAnahtari(kod));
  const sehirler = m ? [...m[1]].map(harf => SEHIRLER[harf]?.split(" ")[0]) : [];
  return m && sehirler.every(Boolean) ? [...sehirler, m[2]].join(" ") : "";
}

/** "esef" → ["sf"]: bitişik söylenen harf adlarını harflere ayırır. */
function harfCozumleri(kelime: string): string[] {
  if (!kelime) return [""];
  if (kelime.length > 10) return [];
  return Object.entries(HARF_ADLARI)
    .filter(([ad]) => kelime.startsWith(ad))
    .flatMap(([ad, harf]) => harfCozumleri(kelime.slice(ad.length)).map(devam => harf + devam));
}

/** Tek sözcüğün karşılık gelebileceği harfler: olduğu gibi, şehir adı ya da harf adları. */
const olasiHarfler = (ham: string) => new Set([ham, ...(SEHIR_HARFI.has(ham) ? [SEHIR_HARFI.get(ham)!] : []), ...harfCozumleri(ham)]);

const AYRAC_SOZU = new Set(["tire", "cizgi", "eksi", "nokta"]);

function kodlariBul(p: Parca[], kodlar: Map<string, StokOzet>): Eslesme[] {
  const anahtarlar = [...kodlar.keys()];
  const bulunan = new Map<string, Eslesme>();
  const sayisalMi = (x?: Parca) => Boolean(x && (x.sayi || sayiKelimesiMi(x.ham)));
  // "B1 sıfır virgül beş gram": virgülden önceki sayı miktarındır, koda (B10) katılmaz.
  const ondalikOrtasi = (i: number) => ["virgul", "nokta"].includes(p[i]?.ham) && sayisalMi(p[i - 1]) && sayisalMi(p[i + 1]);
  // "K 2,5 gram" K25 değildir; ayraçlı sayı ancak kodun kendisinde öyle yazıyorsa eşleşir ("3798.317").
  const ayraclarTutuyor = (stok: StokOzet, bas: number, son: number) =>
    p.slice(bas, son).every(x => !/[.,]/.test(x.ham) || katla(stok.kod).includes(x.ham));
  const gez = (bas: number, i: number, onek: string, sonSayiBas: number, sayiAdedi: number) => {
    const stok = kodlar.get(onek);
    // Ayraç sözcüğü kodun içinde olabilir, sonunda olamaz ("B1 bir nokta beş gram": B11 değil).
    if (stok && !AYRAC_SOZU.has(p[i - 1]?.ham) && !ondalikOrtasi(i) && ayraclarTutuyor(stok, bas, i)) bulunan.set(`${stok.id}:${bas}:${i}`, { stok, bas, son: i, sonSayiBas, sayiAdedi });
    if (i >= p.length) return;
    const dene = (ek: string, sonraki: number, sayiBas: number) => {
      const yeni = onek + ek;
      if (anahtarlar.some(a => a.startsWith(yeni))) gez(bas, sonraki, yeni, sayiBas, sayiAdedi + (/^\d/.test(ek) ? 1 : 0));
    };
    const { ham, sayi } = p[i];
    if (sayi) return dene(ham.replace(/\D/g, ""), i + 1, -1);
    if (onek && AYRAC_SOZU.has(ham)) gez(bas, i + 1, onek, -1, sayiAdedi);
    for (const harfler of olasiHarfler(ham)) dene(harfler, i + 1, -1);
    for (const s of tamSayilar(p, i)) dene(String(s.deger), s.son, i);
  };
  for (let bas = 0; bas < p.length; bas++) gez(bas, bas, "", -1, 0);
  return [...bulunan.values()];
}

/** "SF2 2 bin", "SF2'den 3-5 tane": ayrı söylenen sayı koda yapışıp SF22 / SF23 olmuş olabilir. */
const sayiYapismis = ({ stok, sayiAdedi }: Eslesme) => sayiAdedi > 1 && !/\d[^a-z0-9]+\d/i.test(stok.kod);

/** Kodun sınırı başka türlü de çizilebilir mi? Öyleyse yanlış stoktan düşmemek için sorulur. */
function sinirBelirsiz(p: Parca[], eslesme: Eslesme): boolean {
  const { bas, son } = eslesme;
  if (sayiYapismis(eslesme)) return true;
  // "B yirmiden beş yüz gram": B25 + 100 değil, B20 + 500.
  if (p[son - 1].ham in BIRLER && ["yuz", "bin"].includes(p[son]?.ham)) return true;
  // "ne ka 15": yanlış duyulmuş MK15 olabilir.
  return (p[bas - 1]?.ham ?? "") in HARF_ADLARI;
}

/** Duyulan harflerin gerçek harflerle ortak sayısı; bir harften fazla fark varsa -1. */
function harfYakinligi(duyulan: string, gercek: string): number {
  if (duyulan.length === gercek.length) {
    const ortak = [...duyulan].filter((h, i) => h === gercek[i]).length;
    return ortak === duyulan.length - 1 ? ortak : -1;
  }
  // Ses tanıma harf düşürür ama pek eklemez: yalnızca bir harfi eksik duyulmuş kodlar.
  if (gercek.length !== duyulan.length + 1) return -1;
  return [...gercek].some((_, i) => gercek.slice(0, i) + gercek.slice(i + 1) === duyulan) ? duyulan.length : -1;
}

type YakinKod = { soylenen: string; stoklar: StokOzet[]; bas: number; son: number };

/** "EF 15", "BF15" → SF15: numarası aynı, tek harfi farklı ya da eksik duyulmuş gerçek kodlar. */
function yakinKodlar(p: Parca[], kodlar: Map<string, StokOzet>): YakinKod | null {
  const gercekler = [...kodlar].flatMap(([anahtar, stok]) => { const m = /^([a-z]{1,3})(\d+)$/.exec(anahtar); return m ? [{ stok, harf: m[1], no: m[2] }] : []; });
  let enIyi: (YakinKod & { ortak: number }) | null = null;
  const bak = (harf: string, no: string, bas: number, son: number) => {
    const olculen = gercekler.filter(g => g.no === no).map(g => ({ stok: g.stok, ortak: harfYakinligi(harf, g.harf) }));
    const ortak = Math.max(-1, ...olculen.map(o => o.ortak));
    if (ortak < 0 || (enIyi && ortak <= enIyi.ortak)) return;
    enIyi = { soylenen: (harf + no).toUpperCase(), stoklar: olculen.filter(o => o.ortak === ortak).map(o => o.stok), bas, son, ortak };
  };
  const gez = (bas: number, i: number, harf: string) => {
    if (i >= p.length) return;
    const { ham, sayi } = p[i];
    if (harf && sayi && /^\d+$/.test(ham)) return bak(harf, ham, bas, i + 1);
    if (sayi) return;
    if (harf) for (const s of tamSayilar(p, i)) bak(harf, String(s.deger), bas, s.son);
    if (bilinen(ham) || sayiKelimesiMi(ham)) return;
    for (const ek of olasiHarfler(ham)) if ((harf + ek).length <= 3) gez(bas, i + 1, harf + ek);
  };
  for (let bas = 0; bas < p.length; bas++) gez(bas, bas, "");
  return enIyi;
}

// ── Yorumlama ───────────────────────────────────────────────────────────────

type Yorum = {
  eslesme: Eslesme | null;
  secim?: OkunanMiktar;
  /** 3: kod+tek miktar, 2: yalnızca kod, 1: fazladan sayı var, 0: eksik/bozuk */
  puan: number;
  bolunmus: boolean;
  bilinmeyen: number;
};

function yorumla(p: Parca[], eslesme: Eslesme | null): Yorum {
  const urunAdi = eslesme ? katla(eslesme.stok.ad) : "";
  const tanidik = (k: string) => bilinen(k) || (k.length > 2 && urunAdi.includes(k));
  const miktarlar: OkunanMiktar[] = [];
  let sahipsizBirim = false, bilinmeyen = 0;
  for (let i = 0; i < p.length;) {
    if (eslesme && i === eslesme.bas) { i = eslesme.son; continue; }
    const sinir = eslesme && i < eslesme.bas ? eslesme.bas : p.length;
    const sayi = sayiOku(p, i, sinir);
    if (sayi) {
      const birim = birimOku(p, sayi.son, sinir);
      const sonraki = sayi.son < sinir ? p[sayi.son] : undefined;
      const tanimsizBirim = !birim && Boolean(sonraki && !sonraki.sayi && !bilinen(sonraki.ham) && !sayiKelimesiMi(sonraki.ham));
      miktarlar.push({ deger: sayi.deger, birim: birim?.birim, bas: i, belirsiz: sayi.belirsiz, kelime: sayi.kelime, tanimsizBirim });
      i = birim?.son ?? sayi.son;
      continue;
    }
    const birim = birimOku(p, i, sinir);
    if (birim) { sahipsizBirim = true; i = birim.son; continue; }
    if (!tanidik(p[i].ham)) bilinmeyen++;
    i++;
  }

  const birimli = miktarlar.filter(m => m.birim);
  // Birimsiz "bir" çoğu zaman sayı değil, belirteçtir ("bir bakar mısın").
  const birimsiz = miktarlar.filter(m => !m.birim && !(p[m.bas].ham === "bir" && (birimli.length > 0 || m.tanimsizBirim)));
  const secim = birimli.length === 1 ? birimli[0] : birimli.length === 0 && birimsiz.length === 1 ? birimsiz[0] : undefined;
  const fazla = birimli.length + birimsiz.length > 1;
  // "be yirmi beş gram": B20 + 5 g mi, B25 mi? Sayı öbeği ortadan bölündüyse kesin değildir.
  const obekBolundu = Boolean(eslesme && secim && eslesme.sonSayiBas >= 0 && secim.kelime && secim.bas === eslesme.son
    && tamSayilar(p, eslesme.sonSayiBas).some(s => s.son > eslesme.son));
  // "SF2 bir iki tane": SF21'den 2 mi, SF2'den 1-2 mi?
  const birOncesinde = Boolean(secim?.birim) && miktarlar.some(m => !m.birim && p[m.bas].ham === "bir" && m.bas + 1 === secim!.bas);
  const bolunmus = obekBolundu || birOncesinde;

  let puan: number;
  if (fazla) puan = 1;
  else if (secim) puan = bolunmus && !secim.birim ? 0 : 3;
  else puan = eslesme && !sahipsizBirim ? 2 : 0;
  // "SF2 bir şişe": sondaki sayı sözcüğü koda (SF21) değil, tanınmayan birime aittir.
  const ardindan = eslesme && p[eslesme.son];
  if (puan === 2 && eslesme!.sonSayiBas >= 0 && ardindan && !ardindan.sayi && !tanidik(ardindan.ham) && !sayiKelimesiMi(ardindan.ham)) puan = 0;
  return { eslesme, secim, puan, bolunmus, bilinmeyen };
}

function enIyi(yorumlar: Yorum[]): Yorum[] {
  const puan = Math.max(-1, ...yorumlar.map(y => y.puan));
  const esit = yorumlar.filter(y => y.puan === puan);
  const yapismamis = esit.filter(y => !y.eslesme || !sayiYapismis(y.eslesme));
  const adaylar = yapismamis.length ? yapismamis : esit;
  const uzunluk = (y: Yorum) => (y.eslesme ? y.eslesme.son - y.eslesme.bas : 0);
  const enUzun = Math.max(0, ...adaylar.map(uzunluk));
  const tekil = new Map(adaylar.filter(y => uzunluk(y) === enUzun).map(y => [y.eslesme?.stok.id, y]));
  return [...tekil.values()];
}

/** "B105 gram" → B10 + 5 gram gibi bitişik duyulmuş kod ve miktarı ayırmayı dener. */
function bitisikleriAyir(p: Parca[], kodlar: Map<string, StokOzet>): Yorum[] {
  return p.flatMap((parca, i) => {
    const sonraki = p[i + 1]?.ham;
    if (!/^\d{2,}$/.test(parca.ham) || !sonraki || !(kelimeBirimi(sonraki) || DUS_FIILI.test(sonraki))) return [];
    return Array.from({ length: parca.ham.length - 1 }, (_, k) => k + 1).flatMap(k => {
      const sag = parca.ham.slice(k);
      if (sag.startsWith("0")) return [];
      const bolunen = [...p.slice(0, i), { sayi: true, ham: parca.ham.slice(0, k) }, { sayi: true, ham: sag }, ...p.slice(i + 1)];
      return enIyi(kodlariBul(bolunen, kodlar).filter(e => e.son === i + 1).map(e => yorumla(bolunen, e))).filter(y => y.puan === 3);
    });
  });
}

function tekCumle(metin: string, kodlar: Map<string, StokOzet>, seciliVar: boolean): Komut {
  const p = parcala(metin);
  if (!p.length) return { tip: "bos" };
  const kelimeler = p.filter(x => !x.sayi).map(x => x.ham);
  const varMi = (kalip: RegExp) => kelimeler.some(k => kalip.test(k));
  const yalnizca = (kalip: RegExp, dolgu: Set<string>) => varMi(kalip) && p.every(x => !x.sayi && (kalip.test(x.ham) || dolgu.has(x.ham)));
  const cumle = kelimeler.join(" ");

  if (/\bgeri al(ir|in|iver|alim|sana)?\b/.test(cumle)) return { tip: "geriAl", belirli: p.some(x => x.sayi || sayiKelimesiMi(x.ham)) || kodlariBul(p, kodlar).length > 0 };
  if (IPTAL.test(cumle)) return { tip: "iptal" };
  if (yalnizca(EVET, ONAY_DOLGUSU)) return { tip: "evet" };
  if (yalnizca(HAYIR, DOLGU)) return { tip: "hayir" };
  if (varMi(OLUMSUZ_FIIL) || varMi(OLUMSUZ_SOZ)) return { tip: "olumsuz" };
  const dusFiili = varMi(DUS_FIILI);
  // "Hoş geldin" stok girişi değildir; sayı, kod ya da "stok" sözü aranır.
  const stokSozu = p.some(x => x.sayi || sayiKelimesiMi(x.ham) || /^sto[kg]/.test(x.ham)) || kodlariBul(p, kodlar).length > 0;
  if (stokSozu && (varMi(GIRIS_SOZU) || (varMi(GIRIS_FIILI) && !dusFiili))) return { tip: "giris" };

  const eslesmeler = kodlariBul(p, kodlar);
  const adaylar = enIyi(eslesmeler.map(e => yorumla(p, e)));
  // Soru cümlesi ("SF2 kaç tane var") hiçbir zaman stok düşmez, yalnızca bilgi verir.
  if (varMi(SORU)) return adaylar.length ? { tip: "stok", stok: adaylar[0].eslesme!.stok } : { tip: "bos" };

  const miktarKomutu = (y: Yorum, kesinOlabilir: boolean): Komut => {
    const m = y.secim!;
    // Tanınmayan tek bir sözcük anlamı tersine çevirebilir ("… istemiyorum"); o zaman düşmeden sorulur.
    const net = y.bilinmeyen === 0 && !m.belirsiz && !m.tanimsizBirim && !varMi(GELECEK)
      && (dusFiili || !varMi(DURUM_SOZU)) && !(y.eslesme && sinirBelirsiz(p, y.eslesme));
    const bitisikVirgul = /[a-z]\d+,\d/.test(katla(metin)); // "B1,5 gram": B1 + 5 mi, B + 1,5 mi?
    return {
      tip: "miktar", stok: y.eslesme?.stok, miktar: { deger: m.deger, birim: m.birim },
      kesin: net && kesinOlabilir && !y.bolunmus && !bitisikVirgul && Boolean(m.birim || dusFiili),
      itiraz: varMi(HAYIR), tanimsizBirim: m.tanimsizBirim, belirsizSayi: m.belirsiz,
    };
  };

  if (adaylar.length && adaylar[0].puan >= 2) {
    if (adaylar.length > 1) return { tip: "coklu" };
    const [y] = adaylar;
    // Yalnızca yapışık okuma tutuyorsa yanlış stoğu önermektense kod tek başına istenir.
    if (y.secim && sayiYapismis(y.eslesme!) && eslesmeler.some(e => e.bas === y.eslesme!.bas && !sayiYapismis(e))) return { tip: "ayrilamadi" };
    return y.secim ? miktarKomutu(y, true) : { tip: "stok", stok: y.eslesme!.stok };
  }

  const ayrilan = new Map(bitisikleriAyir(p, kodlar).map(y => [`${y.eslesme!.stok.id}:${y.secim!.deger}`, y]));
  if (ayrilan.size > 1) return { tip: "ayrilamadi" };
  if (ayrilan.size === 1) return miktarKomutu([...ayrilan.values()][0], false);
  if (adaylar.length) {
    if (adaylar.length > 1 || adaylar[0].puan === 1) return { tip: "coklu" };
    // Miktar beklenirken gelen "B5 gram" büyük olasılıkla "5 gram"dır; seçili stok değiştirilmez.
    return seciliVar ? { tip: "ayrilamadi" } : { tip: "stok", stok: adaylar[0].eslesme!.stok };
  }

  const yakin = yakinKodlar(p, kodlar);
  if (yakin) {
    const y = yorumla(p, { stok: yakin.stoklar[0], bas: yakin.bas, son: yakin.son, sonSayiBas: -1, sayiAdedi: 1 });
    const m = y.puan === 3 && !y.secim!.belirsiz && !y.secim!.tanimsizBirim ? y.secim! : undefined;
    return { tip: "yakinKod", soylenen: yakin.soylenen, adaylar: yakin.stoklar, miktar: m && { deger: m.deger, birim: m.birim } };
  }

  const kodBenzeri = katla(metin).match(/\b([a-z]{1,4})[\s-]?(\d[\d.-]*)/);
  if (kodBenzeri && !bilinen(kodBenzeri[1]) && !sayiKelimesiMi(kodBenzeri[1])) {
    const soylenen = (kodBenzeri[1] + kodBenzeri[2]).toUpperCase();
    return kodlar.has(kodAnahtari(soylenen)) ? { tip: "ayrilamadi" } : { tip: "kodYok", soylenen };
  }
  const kodsuz = yorumla(p, null);
  if (kodsuz.puan === 3) {
    const birimli = Boolean(kodsuz.secim!.birim);
    // "Bugün 3 tane kahve içtim" stok komutu değildir.
    if (!seciliVar && !dusFiili && kodsuz.bilinmeyen > 0) return { tip: "bos" };
    if (!seciliVar && !dusFiili && !birimli) return { tip: "yalinSayi", soylenen: String(kodsuz.secim!.deger) };
    // Birimsiz sayı, harfi duyulmamış bir kodun numarası olabilir ("SF15" → "15"); kesin sayılmaz.
    return miktarKomutu(kodsuz, birimli);
  }
  return { tip: kodsuz.puan === 1 ? "coklu" : "bos" };
}

/** "3 tane aldım" / "3 tane almadım" ya da "K15" / "MK15": tanıma iki farklı şey duyduysa kesin sayılmaz. */
const celisir = (ilk: Extract<Komut, { tip: "miktar" }>, diger: Komut) =>
  diger.tip === "olumsuz" || (diger.tip === "miktar" && diger.kesin
    && (diger.stok?.id !== ilk.stok?.id || diger.miktar.deger !== ilk.miktar.deger || diger.miktar.birim !== ilk.miktar.birim));

/**
 * Ses tanımanın aday cümlelerini (en olası önce) tek komuta indirger.
 * İlk aday anlaşılmazsa diğerlerine bakılır, ama o durumda sonuç asla "kesin" sayılmaz.
 * Seçili stok varken yalnız miktar söylenmesi beklenir; yedek adaylar başka stoğa geçiremez.
 */
export function sesliKomut(ifadeler: string[], stoklar: StokOzet[], seciliVar = false): Komut {
  const kodlar = new Map(stoklar.map(s => [kodAnahtari(s.kod), s] as const).filter(([anahtar]) => anahtar));
  const [ilk = { tip: "bos" } as Komut, ...digerleri] = ifadeler.map(ifade => tekCumle(ifade, kodlar, seciliVar));
  const zayif = (k: Komut) => ["bos", "kodYok", "yakinKod", "yalinSayi", "coklu", "ayrilamadi"].includes(k.tip) || (k.tip === "miktar" && !k.stok && !seciliVar);
  const kodlu = (k: Komut) => k.tip === "stok" || (k.tip === "miktar" && Boolean(k.stok));
  const yakin = digerleri.find(k => k.tip === "yakinKod");
  if (seciliVar && ilk.tip === "miktar" && !ilk.stok && !ilk.miktar.birim) {
    // İlk aday yalnızca "15", diğeri "B15" duyduysa söylenen büyük olasılıkla koddur.
    const kod = digerleri.find(kodlu) ?? yakin;
    if (kod) return kod.tip === "miktar" ? { ...kod, kesin: false } : kod;
  }
  if (ilk.tip === "miktar" && digerleri.some(k => celisir(ilk, k))) return { ...ilk, kesin: false };
  if (!zayif(ilk)) return ilk;
  const yedek = digerleri.find(k => (k.tip === "miktar" && (k.stok || seciliVar)) || (k.tip === "stok" && !seciliVar));
  if (yedek?.tip === "miktar") return { ...yedek, kesin: false };
  return yedek ?? (["bos", "kodYok", "yalinSayi"].includes(ilk.tip) ? yakin : undefined) ?? ilk;
}

// ── Sunucuya gitmeden tarayıcıda yakalanan komutlar ─────────────────────────

/** "kaput" her yerde kapatır; "kapat" yalnızca tek başına söylenince (ses tanıma sık karıştırıyor). */
export function kapatmaKomutuMu(metin: string): boolean {
  const kelimeler = parcala(metin).map(x => x.ham);
  return kelimeler.some(k => /^kaput+$/.test(k))
    || (kelimeler.includes("kapat") && kelimeler.every(k => k === "kapat" || EVET.test(k) || DOLGU.has(k)));
}

export const barkodKomutuMu = (metin: string) => parcala(metin).some(x => x.ham.startsWith("barkod"));

const sozcukler = (metin: string) => metin.trim().split(/\s+/).filter(Boolean);
const adMi = (sozcuk: string) => AD_KALIBI.test(katla(sozcuk).replace(/^[^a-z]+/, ""));
const CAGRI_SOZU = new Set(["hey", "hop", "alo", "uyan", "kalk", "uyansana", "canim"]);

export const adGeciyorMu = (metin: string) => sozcukler(metin).some(adMi);

/** Adla birlikte söylenen asıl söz: adın sonrası, yoksa öncesi. Yalnızca seslenildiyse boş döner. */
export function adsizSoz(metin: string): string {
  const s = sozcukler(metin), yer = s.findLastIndex(adMi);
  if (yer < 0) return metin.trim();
  const soz = (parca: string[]) => (parca.every(x => CAGRI_SOZU.has(katla(x).replace(/[^a-z]/g, ""))) ? "" : parca.join(" ").replace(/^[\s,.!?]+|[\s,]+$/g, ""));
  return soz(s.slice(yer + 1)) || soz(s.slice(0, yer));
}
