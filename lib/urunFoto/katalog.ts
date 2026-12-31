import { urunMaskesi } from "./grabcut";

export type Kutu = { x: number; y: number; w: number; h: number };

const CALISMA = 200; // maskenin hesaplandığı uzun kenar
const YARICAP = 3;
const EPS = 60;

function kucult(rgba: Uint8ClampedArray, w: number, h: number, kw: number, kh: number): Uint8ClampedArray {
  const toplam = new Float64Array(kw * kh * 3), adet = new Uint32Array(kw * kh), cikti = new Uint8ClampedArray(kw * kh * 4);
  for (let y = 0; y < h; y++) {
    const ky = Math.min(kh - 1, Math.floor((y * kh) / h));
    for (let x = 0; x < w; x++) {
      const k = ky * kw + Math.min(kw - 1, Math.floor((x * kw) / w)), p = (y * w + x) * 4;
      adet[k]++;
      for (let c = 0; c < 3; c++) toplam[k * 3 + c] += rgba[p + c];
    }
  }
  for (let k = 0; k < kw * kh; k++) {
    for (let c = 0; c < 3; c++) cikti[k * 4 + c] = toplam[k * 3 + c] / (adet[k] || 1);
    cikti[k * 4 + 3] = 255;
  }
  return cikti;
}

/** Zemindeki lekeleri atar, ürün içindeki küçük boşlukları doldurur; o-ring gibi gerçek delikler açık kalır. */
export function maskeyiTemizle(maske: Uint8Array, w: number, h: number): Uint8Array {
  const n = w * h, etiket = new Int32Array(n).fill(-1), parcalar: { uyeler: number[]; deger: number }[] = [];
  for (let b = 0; b < n; b++) {
    if (etiket[b] >= 0) continue;
    const uyeler = [b], no = parcalar.length; etiket[b] = no;
    for (let i = 0; i < uyeler.length; i++) {
      const p = uyeler[i], x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q < 0 || q >= n || etiket[q] >= 0 || maske[q] !== maske[b]) continue;
        etiket[q] = no; uyeler.push(q);
      }
    }
    parcalar.push({ uyeler, deger: maske[b] });
  }
  const enBuyuk = Math.max(0, ...parcalar.filter(p => p.deger === 1).map(p => p.uyeler.length));
  const sonuc = maske.slice();
  for (const { uyeler, deger } of parcalar) {
    if (deger === 1 && uyeler.length < enBuyuk * 0.08) for (const p of uyeler) sonuc[p] = 0;
    if (deger === 0 && uyeler.length < enBuyuk * 0.01) for (const p of uyeler) sonuc[p] = 1;
  }
  return sonuc;
}

/** Kutu ortalaması (toplam alan tablosuyla). */
function ortala(v: Float64Array, w: number, h: number, r: number): Float64Array {
  const t = new Float64Array((w + 1) * (h + 1)), cikti = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    t[(y + 1) * (w + 1) + x + 1] = v[y * w + x] + t[y * (w + 1) + x + 1] + t[(y + 1) * (w + 1) + x] - t[y * (w + 1) + x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    cikti[y * w + x] = (t[y1 * (w + 1) + x1] - t[y0 * (w + 1) + x1] - t[y1 * (w + 1) + x0] + t[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return cikti;
}

/** Renkli kılavuzlu süzgeç (He ve ark.): kaba maskenin kenarını fotoğraftaki gerçek kenara oturtan katsayılar. */
function kenarKatsayilari(kucuk: Uint8ClampedArray, maske: Uint8Array, w: number, h: number): Float64Array[] {
  const n = w * h, kanal = [0, 1, 2].map(c => Float64Array.from({ length: n }, (_, p) => kucuk[p * 4 + c]));
  const carp = (a: ArrayLike<number>, b: ArrayLike<number>) => ortala(Float64Array.from({ length: n }, (_, p) => a[p] * b[p]), w, h, YARICAP);
  const oI = kanal.map(k => ortala(k, w, h, YARICAP)), oM = ortala(Float64Array.from(maske), w, h, YARICAP);
  const oIM = kanal.map(k => carp(k, maske));
  const [rr, rg, rb, gg, gb, bb] = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]].map(([a, b]) => carp(kanal[a], kanal[b]));
  const a = [0, 1, 2].map(() => new Float64Array(n)), b = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    const [r, g, m] = oI.map(k => k[p]);
    const s0 = rr[p] - r * r + EPS, s1 = rg[p] - r * g, s2 = rb[p] - r * m, s4 = gg[p] - g * g + EPS, s5 = gb[p] - g * m, s8 = bb[p] - m * m + EPS;
    const c = [oIM[0][p] - r * oM[p], oIM[1][p] - g * oM[p], oIM[2][p] - m * oM[p]];
    const i0 = s4 * s8 - s5 * s5, i1 = s2 * s5 - s1 * s8, i2 = s1 * s5 - s2 * s4, d = s0 * i0 + s1 * i1 + s2 * i2;
    a[0][p] = (i0 * c[0] + i1 * c[1] + i2 * c[2]) / d;
    a[1][p] = (i1 * c[0] + (s0 * s8 - s2 * s2) * c[1] + (s1 * s2 - s0 * s5) * c[2]) / d;
    a[2][p] = (i2 * c[0] + (s1 * s2 - s0 * s5) * c[1] + (s0 * s4 - s1 * s1) * c[2]) / d;
    b[p] = oM[p] - a[0][p] * r - a[1][p] * g - a[2][p] * m;
  }
  return [...a, b, Float64Array.from(maske)].map(k => ortala(k, w, h, YARICAP));
}

/** Kenarları zaten beyaza yakın ve düzgün mü? Öyleyse zeminin rengini, değilse null döndürür. */
function beyazZemin(kucuk: Uint8ClampedArray, w: number, h: number): number[] | null {
  const kenar: number[][] = [];
  for (let p = 0; p < w * h; p++) {
    const x = p % w, y = (p / w) | 0;
    if (x < 4 || y < 4 || x >= w - 4 || y >= h - 4) kenar.push([kucuk[p * 4], kucuk[p * 4 + 1], kucuk[p * 4 + 2]]);
  }
  const sirali = [0, 1, 2].map(c => kenar.map(k => k[c]).sort((a, b) => a - b));
  const alt = sirali.map(k => k[Math.floor(k.length * 0.05)]);
  return Math.min(...alt) >= 215 && Math.max(...alt) - Math.min(...alt) < 18 ? alt : null;
}

/** Beyaz zeminde kesme yapılmaz, yalnızca zemin tam beyaza çekilir; beyaz kapak gibi parçalar korunur. */
function beyazaCek(rgba: Uint8ClampedArray, w: number, h: number, zemin: number[]): { rgba: Uint8ClampedArray<ArrayBuffer>; kutu: Kutu } | null {
  const cikti = new Uint8ClampedArray(w * h * 4), satir = new Uint32Array(h), sutun = new Uint32Array(w);
  for (let p = 0; p < w * h; p++) {
    let enAz = 255;
    for (let c = 0; c < 3; c++) { const v = (rgba[p * 4 + c] * 255) / zemin[c]; cikti[p * 4 + c] = v; if (v < enAz) enAz = v; }
    cikti[p * 4 + 3] = 255;
    if (enAz < 238) { satir[(p / w) | 0]++; sutun[p % w]++; }
  }
  // Tek tük gürültü pikselleri kutuyu büyütmesin.
  const uclar = (d: Uint32Array, esik: number) => { let a = 0, b = d.length - 1; while (a < b && d[a] < esik) a++; while (b > a && d[b] < esik) b--; return [a, b]; };
  const [x0, x1] = uclar(sutun, h * 0.004), [y0, y1] = uclar(satir, w * 0.004);
  return x1 - x0 < w * 0.03 || y1 - y0 < h * 0.03 ? null : { rgba: cikti, kutu: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}

/**
 * Ürünü beyaz zemine alır. `rgba` yerinde değişmez; ürün ayrılamazsa null döner.
 * Dönen kutu, ürünün görüntüdeki yeridir.
 */
export function beyazZemineAl(rgba: Uint8ClampedArray, w: number, h: number): { rgba: Uint8ClampedArray<ArrayBuffer>; kutu: Kutu } | null {
  const oran = Math.min(1, CALISMA / Math.max(w, h)), kw = Math.max(16, Math.round(w * oran)), kh = Math.max(16, Math.round(h * oran));
  const kucuk = kucult(rgba, w, h, kw, kh);
  const zemin = beyazZemin(kucuk, kw, kh);
  if (zemin) return beyazaCek(rgba, w, h, zemin);
  const maske = maskeyiTemizle(urunMaskesi(kucuk, kw, kh), kw, kh);
  const alan = maske.reduce((t, v) => t + v, 0) / maske.length;
  if (alan < 0.01 || alan > 0.8) return null;

  const kat = kenarKatsayilari(kucuk, maske, kw, kh);
  const cikti = new Uint8ClampedArray(w * h * 4);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const fy = Math.min(kh - 1, Math.max(0, ((y + 0.5) * kh) / h - 0.5)), ya = Math.floor(fy), yb = Math.min(kh - 1, ya + 1), ty = fy - ya;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(kw - 1, Math.max(0, ((x + 0.5) * kw) / w - 0.5)), xa = Math.floor(fx), xb = Math.min(kw - 1, xa + 1), tx = fx - xa;
      const i00 = ya * kw + xa, i01 = ya * kw + xb, i10 = yb * kw + xa, i11 = yb * kw + xb;
      const w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
      const al = (k: Float64Array) => k[i00] * w00 + k[i01] * w01 + k[i10] * w10 + k[i11] * w11;
      const p = (y * w + x) * 4, cevre = al(kat[4]);
      // Maskeden uzakta süzgeç gürültüsüne izin verme.
      let alfa = cevre <= 0.02 ? 0 : cevre >= 0.98 ? 1 : al(kat[0]) * rgba[p] + al(kat[1]) * rgba[p + 1] + al(kat[2]) * rgba[p + 2] + al(kat[3]);
      alfa = Math.min(1, Math.max(0, (alfa - 0.4) / 0.4)); // kenardaki zemin rengini kırp
      for (let c = 0; c < 3; c++) cikti[p + c] = rgba[p + c] * alfa + 255 * (1 - alfa);
      cikti[p + 3] = 255;
      if (alfa > 0.5) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  return x1 < x0 ? null : { rgba: cikti, kutu: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}

/** Dosya adı: ürün kodu, sonraki fotoğraflarda -2, -3… */
export function fotoDosyaAdi(kod: string, mevcutFoto = 0): string {
  const temiz = kod.trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "") || "urun";
  return `${temiz}${mevcutFoto > 0 ? `-${mevcutFoto + 1}` : ""}.jpg`;
}
