export type FarkParcasi = { tur: "ayni" | "eklendi" | "silindi"; metin: string };

// Bu boyutun üstünde kelime kelime karşılaştırma tarayıcıyı yavaşlatır; değişen aralık tek parça gösterilir.
const KARSILASTIRMA_LIMITI = 4_000_000;

/** İki metni kelime düzeyinde karşılaştırır (en uzun ortak alt dizi). */
export function metinFark(onceki: string, yeni: string): FarkParcasi[] {
  const parcala = (metin: string) => metin.match(/\n|[^\S\n]+|\S+/g) ?? [];
  const a = parcala(onceki), b = parcala(yeni);
  const sonuc: FarkParcasi[] = [];
  const ekle = (tur: FarkParcasi["tur"], metin: string) => {
    if (!metin) return;
    const son = sonuc[sonuc.length - 1];
    if (son?.tur === tur) son.metin += metin;
    else sonuc.push({ tur, metin });
  };

  let bas = 0;
  while (bas < a.length && bas < b.length && a[bas] === b[bas]) bas += 1;
  let kuyruk = 0;
  while (kuyruk < a.length - bas && kuyruk < b.length - bas && a[a.length - 1 - kuyruk] === b[b.length - 1 - kuyruk]) kuyruk += 1;
  const x = a.slice(bas, a.length - kuyruk), y = b.slice(bas, b.length - kuyruk);

  ekle("ayni", a.slice(0, bas).join(""));
  if (x.length * y.length > KARSILASTIRMA_LIMITI) {
    ekle("silindi", x.join(""));
    ekle("eklendi", y.join(""));
  } else {
    const en = y.length + 1;
    const ortak = new Uint32Array((x.length + 1) * en);
    for (let i = x.length - 1; i >= 0; i -= 1) {
      for (let j = y.length - 1; j >= 0; j -= 1) {
        ortak[i * en + j] = x[i] === y[j] ? ortak[(i + 1) * en + j + 1] + 1 : Math.max(ortak[(i + 1) * en + j], ortak[i * en + j + 1]);
      }
    }
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { ekle("ayni", x[i]); i += 1; j += 1; }
      else if (j >= y.length || (i < x.length && ortak[(i + 1) * en + j] >= ortak[i * en + j + 1])) { ekle("silindi", x[i]); i += 1; }
      else { ekle("eklendi", y[j]); j += 1; }
    }
  }
  ekle("ayni", a.slice(a.length - kuyruk).join(""));
  return sonuc;
}

/** Bölüm HTML'ini karşılaştırılabilir düz metne çevirir; bağlantı adresleri ve görseller de metne yansır. */
export function htmlMetni(html: string): string {
  const oku = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (!(node instanceof Element)) return "";
    const tag = node.tagName;
    if (tag === "BR") return "\n";
    if (tag === "IMG") return `[görsel: ${node.getAttribute("alt") || "adsız"}]\n`;
    const icerik = Array.from(node.childNodes, oku).join("");
    if (tag === "A") {
      const href = node.getAttribute("href") ?? "";
      return !href || href.replace(/^https?:\/\//, "") === icerik.replace(/^https?:\/\//, "") ? icerik : `${icerik} (${href})`;
    }
    if (tag === "LI") return `• ${icerik.trim()}\n`;
    if (tag === "TD" || tag === "TH") return `${icerik.trim()} | `;
    return /^(P|H[1-6]|TR|BLOCKQUOTE|PRE|DIV|TABLE|UL|OL)$/.test(tag) ? `${icerik.replace(/\n+$/, "")}\n` : icerik;
  };
  // DOMParser belgesi etkisizdir: betik çalışmaz, görsel yüklenmez.
  return oku(new DOMParser().parseFromString(html, "text/html").body).replace(/\n{3,}/g, "\n\n").trim();
}
