// GrabCut (Rother ve ark., 2004): ürünü arka plandan cihaz üzerinde ayırır.
// Ürünün pikselleri değiştirilmez, yalnızca hangi pikselin ürüne ait olduğu hesaplanır.

const K = 5; // her model için renk kümesi sayısı
const GAMMA = 50;
const TUR = 4;
const KESIN = 1e6;

type Model = { agirlik: Float64Array; ortalama: Float64Array; ters: Float64Array; det: Float64Array };

/** Kümeleri k-means ile başlatır. */
function kumele(renk: Float32Array, uyeler: Int32Array): Uint8Array {
  const merkez = new Float64Array(K * 3), kume = new Uint8Array(uyeler.length);
  // En uzak nokta başlangıcı: rastgelelik olmadığı için aynı fotoğraf hep aynı sonucu verir.
  const uzaklik = new Float64Array(uyeler.length).fill(Infinity);
  let secilen = 0;
  for (let k = 0; k < K; k++) {
    for (let c = 0; c < 3; c++) merkez[k * 3 + c] = renk[uyeler[secilen] * 3 + c];
    let enUzak = -1;
    for (let i = 0; i < uyeler.length; i++) {
      let d = 0;
      for (let c = 0; c < 3; c++) d += (renk[uyeler[i] * 3 + c] - merkez[k * 3 + c]) ** 2;
      if (d < uzaklik[i]) uzaklik[i] = d;
      if (uzaklik[i] > enUzak) { enUzak = uzaklik[i]; secilen = i; }
    }
  }
  for (let tur = 0; tur < 8; tur++) {
    const toplam = new Float64Array(K * 3), adet = new Float64Array(K);
    for (let i = 0; i < uyeler.length; i++) {
      let enIyi = Infinity;
      for (let k = 0; k < K; k++) {
        let d = 0;
        for (let c = 0; c < 3; c++) d += (renk[uyeler[i] * 3 + c] - merkez[k * 3 + c]) ** 2;
        if (d < enIyi) { enIyi = d; kume[i] = k; }
      }
      adet[kume[i]]++;
      for (let c = 0; c < 3; c++) toplam[kume[i] * 3 + c] += renk[uyeler[i] * 3 + c];
    }
    for (let k = 0; k < K; k++) if (adet[k]) for (let c = 0; c < 3; c++) merkez[k * 3 + c] = toplam[k * 3 + c] / adet[k];
  }
  return kume;
}

/** Kümelerden Gauss karışım modeli çıkarır. */
function modelle(renk: Float32Array, uyeler: Int32Array, kume: Uint8Array): Model {
  const adet = new Float64Array(K), ortalama = new Float64Array(K * 3), kov = new Float64Array(K * 9);
  for (let i = 0; i < uyeler.length; i++) {
    adet[kume[i]]++;
    for (let c = 0; c < 3; c++) ortalama[kume[i] * 3 + c] += renk[uyeler[i] * 3 + c];
  }
  for (let k = 0; k < K; k++) if (adet[k]) for (let c = 0; c < 3; c++) ortalama[k * 3 + c] /= adet[k];
  for (let i = 0; i < uyeler.length; i++) {
    const k = kume[i];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++)
      kov[k * 9 + a * 3 + b] += (renk[uyeler[i] * 3 + a] - ortalama[k * 3 + a]) * (renk[uyeler[i] * 3 + b] - ortalama[k * 3 + b]);
  }
  const agirlik = new Float64Array(K), ters = new Float64Array(K * 9), det = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    if (!adet[k]) continue;
    agirlik[k] = adet[k] / uyeler.length;
    const m = Array.from({ length: 9 }, (_, j) => kov[k * 9 + j] / adet[k] + (j % 4 === 0 ? 4 : 0)); // köşegene gürültü payı
    const d = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
    det[k] = d;
    ters.set([
      m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4],
      m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5],
      m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3],
    ].map(v => v / d), k * 9);
  }
  return { agirlik, ortalama, ters, det };
}

function bilesen(m: Model, k: number, renk: Float32Array, p: number): number {
  if (!m.agirlik[k]) return 0;
  const x = renk[p * 3] - m.ortalama[k * 3], y = renk[p * 3 + 1] - m.ortalama[k * 3 + 1], z = renk[p * 3 + 2] - m.ortalama[k * 3 + 2], t = k * 9, s = m.ters;
  const uzak = x * (s[t] * x + s[t + 1] * y + s[t + 2] * z) + y * (s[t + 3] * x + s[t + 4] * y + s[t + 5] * z) + z * (s[t + 6] * x + s[t + 7] * y + s[t + 8] * z);
  return (m.agirlik[k] / Math.sqrt(m.det[k])) * Math.exp(-uzak / 2);
}

function yakinKume(m: Model, renk: Float32Array, p: number): number {
  let enIyi = -1, secim = 0;
  for (let k = 0; k < K; k++) { const v = bilesen(m, k, renk, p); if (v > enIyi) { enIyi = v; secim = k; } }
  return secim;
}

function maliyet(m: Model, renk: Float32Array, p: number): number {
  let t = 0;
  for (let k = 0; k < K; k++) t += bilesen(m, k, renk, p);
  return -Math.log(t + 1e-30);
}

/**
 * Boykov–Kolmogorov en küçük kesim. `uc` kaynak(+)/hedef(−) kapasitesi, `kap[p*8+y]` p'den y yönüne kapasite.
 * Dönen dizide 1 = kaynak tarafı (ürün).
 */
function enKucukKesim(uc: Float64Array, kap: Float64Array, komsu: (p: number, y: number) => number): Uint8Array {
  const n = uc.length, BOS = -1, UC = 8;
  const agac = new Int8Array(n), ebeveyn = new Int8Array(n).fill(BOS), damga = new Int32Array(n), mesafe = new Int32Array(n);
  const karsi = (y: number) => 7 - y;
  let kuyruk: number[] = [], bas = 0, zaman = 0;
  const bekliyor = new Uint8Array(n);
  const ekle = (p: number) => { if (!bekliyor[p]) { bekliyor[p] = 1; kuyruk.push(p); } };
  for (let p = 0; p < n; p++) if (uc[p]) { agac[p] = uc[p] > 0 ? 1 : -1; ebeveyn[p] = UC; mesafe[p] = 1; ekle(p); }

  /** p'nin ağaç köküne bağlıysa uzaklığını, değilse sonsuz döndürür. */
  const kokUzakligi = (baslangic: number): number => {
    let p = baslangic, d = 0;
    for (;;) {
      if (damga[p] === zaman) { d += mesafe[p]; break; }
      if (ebeveyn[p] === BOS) return Infinity;
      d++;
      if (ebeveyn[p] === UC) { damga[p] = zaman; mesafe[p] = 1; break; }
      p = komsu(p, ebeveyn[p]);
    }
    for (let q = baslangic, k = d; damga[q] !== zaman; q = komsu(q, ebeveyn[q])) { damga[q] = zaman; mesafe[q] = k--; }
    return d;
  };

  while (bas < kuyruk.length) {
    const p = kuyruk[bas];
    let sKok = -1, sYon = 0;
    if (agac[p]) {
      for (let y = 0; y < 8; y++) {
        const q = komsu(p, y);
        if (q < 0 || (agac[p] > 0 ? kap[p * 8 + y] : kap[q * 8 + karsi(y)]) <= 1e-9) continue;
        if (!agac[q]) { agac[q] = agac[p]; ebeveyn[q] = karsi(y); damga[q] = damga[p]; mesafe[q] = mesafe[p] + 1; ekle(q); }
        else if (agac[q] !== agac[p]) { if (agac[p] > 0) { sKok = p; sYon = y; } else { sKok = q; sYon = karsi(y); } break; }
      }
    }
    if (sKok < 0) {
      bekliyor[p] = 0; bas++;
      if (bas > 65536) { kuyruk = kuyruk.slice(bas); bas = 0; }
      continue;
    }

    // Akışı artır
    const tKok = komsu(sKok, sYon);
    let akis = kap[sKok * 8 + sYon], q = sKok;
    for (; ebeveyn[q] !== UC; q = komsu(q, ebeveyn[q])) { const e = komsu(q, ebeveyn[q]); akis = Math.min(akis, kap[e * 8 + karsi(ebeveyn[q])]); }
    akis = Math.min(akis, uc[q]);
    for (q = tKok; ebeveyn[q] !== UC; q = komsu(q, ebeveyn[q])) akis = Math.min(akis, kap[q * 8 + ebeveyn[q]]);
    akis = Math.min(akis, -uc[q]);

    const yetim: number[] = [];
    kap[sKok * 8 + sYon] -= akis; kap[tKok * 8 + karsi(sYon)] += akis;
    for (q = sKok; ebeveyn[q] !== UC;) {
      const y = ebeveyn[q], e = komsu(q, y);
      kap[e * 8 + karsi(y)] -= akis; kap[q * 8 + y] += akis;
      if (kap[e * 8 + karsi(y)] <= 1e-9) { ebeveyn[q] = BOS; yetim.push(q); }
      q = e;
    }
    uc[q] -= akis; if (uc[q] <= 1e-9) { uc[q] = 0; ebeveyn[q] = BOS; yetim.push(q); }
    for (q = tKok; ebeveyn[q] !== UC;) {
      const y = ebeveyn[q], e = komsu(q, y);
      kap[q * 8 + y] -= akis; kap[e * 8 + karsi(y)] += akis;
      if (kap[q * 8 + y] <= 1e-9) { ebeveyn[q] = BOS; yetim.push(q); }
      q = e;
    }
    uc[q] += akis; if (uc[q] >= -1e-9) { uc[q] = 0; ebeveyn[q] = BOS; yetim.push(q); }

    // Kopan dalları yeniden bağla
    zaman++;
    while (yetim.length) {
      const o = yetim.pop()!;
      let enIyi = Infinity, yon = BOS;
      for (let y = 0; y < 8; y++) {
        const e = komsu(o, y);
        if (e < 0 || agac[e] !== agac[o] || ebeveyn[e] === BOS || (agac[o] > 0 ? kap[e * 8 + karsi(y)] : kap[o * 8 + y]) <= 1e-9) continue;
        const d = kokUzakligi(e);
        if (d < enIyi) { enIyi = d; yon = y; }
      }
      if (yon !== BOS) { ebeveyn[o] = yon; damga[o] = zaman; mesafe[o] = enIyi + 1; continue; }
      for (let y = 0; y < 8; y++) {
        const e = komsu(o, y);
        if (e < 0 || agac[e] !== agac[o]) continue;
        if ((agac[o] > 0 ? kap[e * 8 + karsi(y)] : kap[o * 8 + y]) > 1e-9) ekle(e);
        if (ebeveyn[e] !== BOS && ebeveyn[e] !== UC && komsu(e, ebeveyn[e]) === o) { ebeveyn[e] = BOS; yetim.push(e); }
      }
      agac[o] = 0;
    }
  }
  return Uint8Array.from(agac, a => (a > 0 ? 1 : 0));
}

/**
 * RGBA görüntüde, `kenar` oranındaki dış çerçeveyi arka plan sayarak ürün maskesini bulur.
 * Dönen dizide 1 = ürün, 0 = arka plan.
 */
export function urunMaskesi(rgba: Uint8ClampedArray, w: number, h: number, kenar = 0.05): Uint8Array {
  const n = w * h, renk = new Float32Array(n * 3);
  for (let p = 0; p < n; p++) for (let c = 0; c < 3; c++) renk[p * 3 + c] = rgba[p * 4 + c];

  const DX = [-1, 0, 1, -1, 1, -1, 0, 1], DY = [-1, -1, -1, 0, 0, 1, 1, 1];
  const komsular = new Int32Array(n * 8);
  for (let p = 0; p < n; p++) for (let y = 0; y < 8; y++) {
    const x = (p % w) + DX[y], r = ((p / w) | 0) + DY[y];
    komsular[p * 8 + y] = x < 0 || x >= w || r < 0 || r >= h ? -1 : r * w + x;
  }
  const komsu = (p: number, y: number) => komsular[p * 8 + y];
  const fark = (p: number, q: number) => (renk[p * 3] - renk[q * 3]) ** 2 + (renk[p * 3 + 1] - renk[q * 3 + 1]) ** 2 + (renk[p * 3 + 2] - renk[q * 3 + 2]) ** 2;

  let toplam = 0, adet = 0;
  for (let p = 0; p < n; p++) for (let y = 4; y < 8; y++) { const q = komsu(p, y); if (q >= 0) { toplam += fark(p, q); adet++; } }
  const beta = 1 / (2 * (toplam / adet) + 1e-6);
  const kenarKap = new Float64Array(n * 8);
  for (let p = 0; p < n; p++) for (let y = 0; y < 8; y++) {
    const q = komsu(p, y);
    if (q >= 0) kenarKap[p * 8 + y] = (GAMMA / (DX[y] && DY[y] ? Math.SQRT2 : 1)) * Math.exp(-beta * fark(p, q));
  }

  const mx = Math.max(1, Math.round(w * kenar)), my = Math.max(1, Math.round(h * kenar));
  const disarida = (p: number) => { const x = p % w, r = (p / w) | 0; return x < mx || x >= w - mx || r < my || r >= h - my; };
  let maske: Uint8Array = Uint8Array.from({ length: n }, (_, p) => (disarida(p) ? 0 : 1));

  let modeller: [Model, Model] | null = null;
  for (let tur = 0; tur < TUR; tur++) {
    const gruplar = [0, 1].map(s => { const u: number[] = []; for (let p = 0; p < n; p++) if (maske[p] === s) u.push(p); return Int32Array.from(u); });
    if (gruplar[0].length < K * 4 || gruplar[1].length < K * 4) break;
    const onceki: [Model, Model] | null = modeller;
    modeller = gruplar.map((u, s) => modelle(renk, u, onceki ? Uint8Array.from(u, p => yakinKume(onceki[s], renk, p)) : kumele(renk, u))) as [Model, Model];
    const uc = new Float64Array(n);
    for (let p = 0; p < n; p++) uc[p] = disarida(p) ? -KESIN : maliyet(modeller[0], renk, p) - maliyet(modeller[1], renk, p);
    maske = enKucukKesim(uc, kenarKap.slice(), komsu);
  }
  return maske;
}
