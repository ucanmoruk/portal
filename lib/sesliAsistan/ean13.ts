// EAN-13 kamera okuyucusu. iPhone'da (Safari) yerleşik BarcodeDetector olmadığı için gerekir.
// Portalın bastığı tüm stok etiketleri EAN-13'tür; başka biçim bilerek desteklenmez.

const L_GENISLIK = ["3211", "2221", "2122", "1411", "1132", "1231", "1114", "1312", "1213", "3112"].map(s => [...s].map(Number));
const G_GENISLIK = L_GENISLIK.map(d => [...d].reverse());
// İlk hane, sol yarıdaki L(0)/G(1) dizilişinden çıkar.
const ILK_HANE = ["000000", "001011", "001101", "001110", "010011", "011001", "011100", "010101", "010110", "011010"];
const CIZGI_SAYISI = 59; // 3 + 6×4 + 5 + 6×4 + 3

export function ean13Gecerli(kod: string): boolean {
  if (!/^\d{13}$/.test(kod)) return false;
  const toplam = [...kod].reduce((t, h, i) => t + Number(h) * (i % 2 ? 3 : 1), 0);
  return toplam % 10 === 0;
}

/** Eşik geçişlerinin alt-piksel konumları; ilk geçiş açıktan koyuya olacak şekilde başlar. */
function gecisler(satir: Float32Array, esik: Float32Array): { konum: number[]; ilkKoyu: boolean } {
  const konum: number[] = [];
  let koyu = satir[0] < esik[0];
  const ilkKoyu = koyu;
  for (let i = 1; i < satir.length; i++) {
    const simdi = satir[i] < esik[i];
    if (simdi === koyu) continue;
    const a = satir[i - 1] - esik[i - 1], b = satir[i] - esik[i];
    konum.push(i - 1 + a / (a - b));
    koyu = simdi;
  }
  return { konum, ilkKoyu };
}

function haneBul(g: number[], tablolar: number[][][]): { hane: number; tablo: number } | null {
  const toplam = g[0] + g[1] + g[2] + g[3];
  let enIyi = Infinity, ikinci = Infinity, hane = -1, tablo = -1;
  tablolar.forEach((t, ti) => t.forEach((desen, h) => {
    let fark = 0;
    for (let k = 0; k < 4; k++) fark += Math.abs((g[k] * 7) / toplam - desen[k]);
    if (fark < enIyi) { ikinci = enIyi; enIyi = fark; hane = h; tablo = ti; }
    else if (fark < ikinci) ikinci = fark;
  }));
  return enIyi < 1.6 && ikinci - enIyi > 0.15 ? { hane, tablo } : null;
}

function cizgilerdenCoz(konum: number[], ilkKoyu: boolean): string | null {
  // konum[i]..konum[i+1] aralığı: ilkKoyu değilse çift i'ler koyudur.
  for (let bas = ilkKoyu ? 1 : 0; bas + CIZGI_SAYISI < konum.length; bas += 2) {
    const modul = (konum[bas + CIZGI_SAYISI] - konum[bas]) / 95;
    if (modul < 0.9) continue;
    const g = Array.from({ length: CIZGI_SAYISI }, (_, i) => konum[bas + i + 1] - konum[bas + i]);
    const koruma = [0, 1, 2, 27, 28, 29, 30, 31, 56, 57, 58];
    if (koruma.some(i => Math.abs(g[i] / modul - 1) > 0.65)) continue;
    // Çevredeki boşluk: rastgele çizgi dizilerini eler.
    if (bas > 0 && konum[bas] - konum[bas - 1] < 3 * modul) continue;
    const bitis = bas + CIZGI_SAYISI;
    if (bitis + 1 < konum.length && konum[bitis + 1] - konum[bitis] < 3 * modul) continue;

    let sol = "", dizilis = "", sag = "";
    for (let h = 0; h < 6; h++) {
      const l = haneBul(g.slice(3 + h * 4, 7 + h * 4), [L_GENISLIK, G_GENISLIK]);
      const r = haneBul(g.slice(32 + h * 4, 36 + h * 4), [L_GENISLIK]);
      if (!l || !r) break;
      sol += l.hane; dizilis += l.tablo; sag += r.hane;
    }
    const ilk = ILK_HANE.indexOf(dizilis);
    const kod = `${ilk}${sol}${sag}`;
    if (ilk >= 0 && ean13Gecerli(kod)) return kod;
  }
  return null;
}

function satirCoz(satir: Float32Array): string | null {
  const n = satir.length;
  let enAz = Infinity, enCok = -Infinity;
  for (const v of satir) { if (v < enAz) enAz = v; if (v > enCok) enCok = v; }
  if (enCok - enAz < 30) return null;

  const toplam = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) toplam[i + 1] = toplam[i] + satir[i];
  const ortalama = (yari: number) => Float32Array.from(satir, (_, i) => {
    const a = Math.max(0, i - yari), b = Math.min(n, i + yari + 1);
    return (toplam[b] - toplam[a]) / (b - a);
  });
  // Sabit eşik düzgün ışıkta, kayan ortalama gölgeli etikette iyi çalışır.
  for (const esik of [new Float32Array(n).fill((enAz + enCok) / 2), ortalama(n >> 4), ortalama(n >> 5)]) {
    for (const aday of [satir, Float32Array.from(satir).reverse()]) {
      const { konum, ilkKoyu } = gecisler(aday, aday === satir ? esik : Float32Array.from(esik).reverse());
      const kod = cizgilerdenCoz(konum, ilkKoyu);
      if (kod) return kod;
    }
  }
  return null;
}

/** RGBA piksel verisinde EAN-13 arar. Yatay, dikey ve ters duran barkodları okur. */
export function ean13Coz(rgba: Uint8ClampedArray, w: number, h: number): string | null {
  const tara = (uzunluk: number, diger: number, piksel: (i: number, j: number) => number): string | null => {
    const SATIR = 17, KALINLIK = 2;
    for (let s = 0; s < SATIR; s++) {
      // Ortadan kenarlara doğru
      const kayma = Math.ceil(s / 2) * (s % 2 ? 1 : -1);
      const orta = Math.round(diger / 2 + (kayma * diger) / (SATIR + 1));
      const satir = new Float32Array(uzunluk);
      for (let i = 0; i < uzunluk; i++) {
        let t = 0;
        for (let k = -KALINLIK; k <= KALINLIK; k++) {
          const p = piksel(i, Math.min(diger - 1, Math.max(0, orta + k))) * 4;
          t += rgba[p] * 0.3 + rgba[p + 1] * 0.59 + rgba[p + 2] * 0.11;
        }
        satir[i] = t / (2 * KALINLIK + 1);
      }
      const kod = satirCoz(satir);
      if (kod) return kod;
    }
    return null;
  };
  return tara(w, h, (x, y) => y * w + x) ?? tara(h, w, (y, x) => y * w + x);
}
