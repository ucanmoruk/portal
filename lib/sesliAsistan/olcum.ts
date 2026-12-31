// Yanıttaki değerler kaynakta aynen var mı? Kuşkuda reddeder; o zaman robot cümle kurmaz, bölümü aynen okur.
import { katla } from "./komut";

// Uzun yazımlar ek alabilir ("litrelik", "dakikadan"), kısaltmalar alamaz.
const BIRIMLER: [ad: string, yazim: string][] = [
  ["ul", "mikrolitre[a-z]*|mikrol|ul"], ["ug", "mikrogram[a-z]*|mikrog|ug"], ["um", "mikrometre[a-z]*|mikron[a-z]*|mikrom|um"], ["ng", "nanogram[a-z]*|ng"], ["nm", "nanometre[a-z]*|nm"],
  ["ml", "mililitre[a-z]*|ml"], ["mg", "miligram[a-z]*|mg"], ["mm", "milimetre[a-z]*|mm"], ["cm", "santimetre[a-z]*|cm"], ["kg", "kilo[a-z]*|kg"], ["g", "gram[a-z]*|gr|g"], ["l", "litre[a-z]*|lt|l"], ["m", "metre[a-z]*|m"],
  ["c", "° ?c|derece[a-z]*|°|c"], ["sn", "saniye[a-z]*|sn"], ["dk", "dakika[a-z]*|dak|dk"], ["saat", "saat[a-z]*|sa"], ["gun", "gun[a-z]*"], ["hafta", "hafta[a-z]*"], ["ay", "ay(?:lik|da|dan|dir|a|i)?"], ["yil", "yil[a-z]*"],
  ["ppm", "ppm"], ["ppb", "ppb"], ["kob", "kob|cfu"], ["devir", "devir[a-z]*|rpm"], ["damla", "damla[a-z]*"], ["mol", "mol[a-z]*"], ["bar", "bar"], ["kez", "kez|kere|defa"], ["adet", "adet[a-z]*|tane[a-z]*"],
];
const BIRIM = BIRIMLER.map(([, yazim]) => yazim).join("|");
const birimAdi = (yazim: string) => BIRIMLER.find(([, y]) => new RegExp(`^(?:${y})$`).test(yazim))?.[0] ?? yazim;

// ── Yazıyla sayılar ─────────────────────────────────────────────────────────

const BIRLIK: Record<string, number> = { sıfır: 0, bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9 };
const ONLUK: Record<string, number> = { on: 10, yirmi: 20, otuz: 30, kırk: 40, elli: 50, altmış: 60, yetmiş: 70, seksen: 80, doksan: 90, yüz: 100, bin: 1000 };
const SAYI_SOZU = new RegExp(`(?<!\\p{L})(?:(${Object.keys(ONLUK).join("|")}) ?(${Object.keys(BIRLIK).join("|")})?|(${Object.keys(BIRLIK).filter(b => b !== "bir").join("|")}))(?:ş?[ea]r)?(?!\\p{L})`, "gu");
/** "On beş", "onbeş", "beşer" → rakam. Yalnız "bir" sayı olmayabilir; birimi varsa ayrıca çevrilir. */
const rakamla = (metin: string) => metin.replace(SAYI_SOZU, (_, on?: string, ek?: string, tek?: string) => String(tek ? BIRLIK[tek] : ONLUK[on!] + (ek ? BIRLIK[ek] : 0)));

// ── Yazım birliği ───────────────────────────────────────────────────────────

/** Aynı değerin farklı yazımlarını birleştirir. Eksi işareti "~" olur, aralık tiresiyle karışmaz. */
function duzle(metin: string): string {
  const kucuk = metin.toLocaleLowerCase("tr").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s+/g, " ")
    .replace(/[⁰º˚] ?c(?!\p{L})/gu, "°c").replace(/(?<=\d) ?o ?c(?!\p{L})/gu, " °c")
    .replace(/(?<=\d)([⁺⁻]?)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, isaret: string, us: string) => `^${isaret === "⁻" ? "-" : ""}${[...us].map(r => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(r)).join("")}`);
  return katla(rakamla(kucuk))
    .replace(/(\d+) ?\(\1\)/g, "$1") // "5 (beş) yıl"
    .replace(/\+ ?\/ ?-|\barti eksi\b/g, "±").replace(/\( ?± ?([\d.,]+) ?\)/g, "± $1")
    .replace(/(\d) ?(?:\^|uzeri) ?(?=\d|-|eksi)/g, "$1^").replace(/\^(?:eksi|-) ?/g, "^-")
    .replace(/(\d) ?(?:[x×*]|carpi) ?(?=10\^)/g, "$1x")
    .replace(/\byarim\b/g, "0,5").replace(/\bceyrek\b/g, "0,25").replace(/(\d+) ?bucuk/g, "$1,5")
    .replace(new RegExp(`\\bbir (?=(?:${BIRIM})(?![a-z0-9]))`, "g"), "1 ")
    .replace(/\beksi ?(?=\d)/g, "~").replace(/(?<![\da-z^)]|[\d°%] |°c )-(?=\d)/g, "~").replace(/(?<![\da-z^)]|[\d°%] |°c )- (?=[\d.,]+ ?(?:°|derece))/g, "~")
    .replace(/\bph(?=\d)/g, "ph ").replace(/([a-z°])\.(?=\d)/g, "$1. ").replace(/ bolu /g, "/").replace(/(?<=\d):(?=\d)/g, "/");
}

const SAYI = String.raw`~?\d+(?:[.,]\d+)*(?:/\d+)*(?:x10)?(?:\^-?\d+)?`;
const OLCUM = new RegExp(`(?<![a-z0-9.,^~]|\\d/)(% ?|yuzde )?(± ?)?(${SAYI})(?: ?(-|ila|ile|veya|±) ?(${SAYI}))?(?:'[a-z]{1,4})?(?: ?(${BIRIM})(?![a-z0-9])(?: ?/ ?(\\d+ ?)?([a-z]+))?| ?(%))?`, "g");

/** "5–10 litrelik" → 5 l, 10 l; "20 ± 2 °C" → 20 c, ±2 c; "10 mg/L" → 10 mg/l; "7 KOB/15 dakika" → 7 kob/15dk */
function olcumler(metin: string): string[] {
  return [...duzle(metin).matchAll(OLCUM)].flatMap(([, yuzde, tolerans, a, bag, b, birim, kacta, payda, yuzdeSon]) => {
    const ad = yuzde || yuzdeSon ? "%" : birim ? birimAdi(birim) + (payda ? `/${(kacta ?? "").trim()}${birimAdi(payda)}` : "") : "";
    return [`${tolerans ? "±" : ""}${a}`, ...(b ? [`${bag === "±" ? "±" : ""}${b}`] : [])].map(s => `${s.replace(/,/g, ".")} ${ad}`);
  });
}

/** Madde numarası değer değildir: "5. Yıkama" yanıtta "5 kez" olmasın. */
const maddesiz = (metin: string) => metin.replace(/^\s*\d+(?:\.\d+)*[.)]\s+/gm, "");

/** Yanıttaki her sayı kaynakta aynı birimle geçmeli; birimsiz söylenen sayı kaynakta da birimsiz olmalı. */
export function sayilarUyuyor(yanit: string, kaynak: string): boolean {
  const kaynakta = new Set(maddesiz(kaynak).split("\n").flatMap(olcumler));
  return olcumler(yanit).every(o => kaynakta.has(o));
}
