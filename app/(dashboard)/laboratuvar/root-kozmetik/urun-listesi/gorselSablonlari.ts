// Ürün görsellerini tarayıcıda, canvas ile şablondan üretir (AI ve sunucu
// maliyeti yok). Ürün fotoğrafı piksel olarak değiştirilmez; yalnızca
// düz arka planı istenirse temizlenir ve şablon üzerine yerleştirilir.

// g1, g2, t3–t5: Trendyol seti (sıra = Trendyol'daki görsel sırası) · g3, g4: sosyal medya.
// g1/g2 adları eski kayıtlarla uyum için korunur.
/** Metni olmayan şablon üretilmez (ör. bileşen görseline özellik maddesi basılmasın). Eksik alanın adını döner. */
export function sablonEksik(tur: SablonTuru, v: Pick<SablonVeri, "bilesenler" | "kullanim">): string | null {
  if (tur === "t3" && !v.bilesenler.length) return "Öne çıkan bileşenler";
  if (tur === "t4" && !v.kullanim.length) return "Kullanım adımları";
  return null;
}

export type SablonTuru = "g1" | "g2" | "t3" | "t4" | "t5" | "g3" | "g4";
export type SablonGrup = "trendyol" | "sosyal";
export type SablonTanim = { tur: SablonTuru; grup: SablonGrup; ad: string; amac: string; w: number; h: number; mime: "image/jpeg" | "image/png" };

export const SABLONLAR: SablonTanim[] = [
  { tur: "g1", grup: "trendyol", ad: "1 · Ana görsel", amac: "Beyaz fon, yazısız (kapak)", w: 1200, h: 1800, mime: "image/jpeg" },
  { tur: "g2", grup: "trendyol", ad: "2 · Özellik kartı", amac: "Ürün adı, miktar, 3 madde", w: 1200, h: 1800, mime: "image/jpeg" },
  { tur: "t3", grup: "trendyol", ad: "3 · Öne çıkan bileşenler", amac: "İçindekilerden 3 bileşen", w: 1200, h: 1800, mime: "image/jpeg" },
  { tur: "t4", grup: "trendyol", ad: "4 · Kullanım şekli", amac: "3 adımda uygulama", w: 1200, h: 1800, mime: "image/jpeg" },
  { tur: "t5", grup: "trendyol", ad: "5 · İçindekiler ve ölçü", amac: "INCI listesi + nominal miktar", w: 1200, h: 1800, mime: "image/jpeg" },
  { tur: "g3", grup: "sosyal", ad: "Gönderi", amac: "Instagram / Facebook · kare", w: 1080, h: 1080, mime: "image/jpeg" },
  { tur: "g4", grup: "sosyal", ad: "Hikâye", amac: "Instagram / Facebook · story", w: 1080, h: 1920, mime: "image/jpeg" },
];

export type SablonVeri = {
  urunAdi: string; nominalMiktar: string; slogan: string; maddeler: string[]; renk: string;
  bilesenler: { ad: string; aciklama: string }[]; kullanim: string[]; inci: string;
};

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export function gorselYukle(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Ana görsel yüklenemedi."));
    img.src = url;
  });
}

function tuval(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Tarayıcı canvas desteklemiyor.");
  return { c, ctx };
}

/**
 * Ürün katmanı: kenarlardan başlayarak köşe rengine yakın (düz fon) pikselleri
 * şeffaflaştırır (flood fill), sonra boş kenarları kırpar. Ürünün içindeki
 * beyaz alanlar kenara bağlı olmadığı için korunur.
 */
export function urunKatmani(img: HTMLImageElement, temizle: boolean, tolerans = 28): HTMLCanvasElement {
  const maxKenar = 1600;
  const olcek = Math.min(1, maxKenar / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * olcek));
  const h = Math.max(1, Math.round(img.naturalHeight * olcek));
  const { c, ctx } = tuval(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;

  if (temizle) {
    // Referans fon rengi: dört köşenin ortalaması
    const kose = [0, w - 1, (h - 1) * w, h * w - 1];
    const ref = [0, 1, 2].map(k => kose.reduce((s, i) => s + px[i * 4 + k], 0) / 4);
    const yakin = (i: number) => px[i * 4 + 3] > 0 &&
      Math.abs(px[i * 4] - ref[0]) <= tolerans && Math.abs(px[i * 4 + 1] - ref[1]) <= tolerans && Math.abs(px[i * 4 + 2] - ref[2]) <= tolerans;
    const ziyaret = new Uint8Array(w * h);
    const yigin: number[] = [];
    for (let x = 0; x < w; x++) yigin.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y++) yigin.push(y * w, y * w + w - 1);
    while (yigin.length) {
      const i = yigin.pop()!;
      if (ziyaret[i]) continue;
      ziyaret[i] = 1;
      if (!yakin(i) && px[i * 4 + 3] > 0) continue;
      px[i * 4 + 3] = 0;
      const x = i % w, y = (i - x) / w;
      if (x > 0) yigin.push(i - 1);
      if (x < w - 1) yigin.push(i + 1);
      if (y > 0) yigin.push(i - w);
      if (y < h - 1) yigin.push(i + w);
    }
    ctx.putImageData(data, 0, 0);
  }

  // Şeffaf kenarları kırp
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (px[(y * w + x) * 4 + 3] > 8) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (maxX < 0) return c; // tamamen boş: olduğu gibi bırak
  const kw = maxX - minX + 1, kh = maxY - minY + 1;
  const out = tuval(kw, kh);
  out.ctx.drawImage(c, minX, minY, kw, kh, 0, 0, kw, kh);
  return out.c;
}

// ── Çizim yardımcıları ──────────────────────────────────────────────────────
function hexRgb(hex: string): [number, number, number] {
  const m = hex.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 113, 227];
}
/** Rengi beyazla karıştırır: oran 0 → renk, 1 → beyaz */
function acik(hex: string, oran: number) {
  const [r, g, b] = hexRgb(hex);
  const k = (v: number) => Math.round(v + (255 - v) * oran);
  return `rgb(${k(r)}, ${k(g)}, ${k(b)})`;
}
function koyu(hex: string, oran: number) {
  const [r, g, b] = hexRgb(hex);
  const k = (v: number) => Math.round(v * (1 - oran));
  return `rgb(${k(r)}, ${k(g)}, ${k(b)})`;
}

/** Ürünü kutuya sığdırır (oran korunur), altına yumuşak gölge çizer. Alt kenarı döner. */
function urunYerlestir(ctx: CanvasRenderingContext2D, urun: HTMLCanvasElement, x: number, y: number, w: number, h: number, golge = true) {
  const s = Math.min(w / urun.width, h / urun.height);
  const dw = urun.width * s, dh = urun.height * s;
  const dx = x + (w - dw) / 2, dy = y + (h - dh) / 2;
  if (golge) {
    ctx.save();
    const g = ctx.createRadialGradient(dx + dw / 2, dy + dh, 0, dx + dw / 2, dy + dh, dw * 0.55);
    g.addColorStop(0, "rgba(0,0,0,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(dx + dw / 2, dy + dh, dw * 0.55, Math.max(12, dh * 0.04), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.drawImage(urun, dx, dy, dw, dh);
  return dy + dh;
}

function satirlar(ctx: CanvasRenderingContext2D, metin: string, maxW: number, maxSatir: number) {
  const kelimeler = metin.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let satir = "";
  for (const k of kelimeler) {
    const aday = satir ? `${satir} ${k}` : k;
    if (ctx.measureText(aday).width <= maxW || !satir) satir = aday;
    else { out.push(satir); satir = k; }
  }
  if (satir) out.push(satir);
  if (out.length > maxSatir) {
    const kesik = out.slice(0, maxSatir);
    let son = kesik[maxSatir - 1];
    while (son && ctx.measureText(`${son}…`).width > maxW) son = son.slice(0, -1);
    kesik[maxSatir - 1] = `${son.trimEnd()}…`;
    return kesik;
  }
  return out;
}

/** Metni sarar ve çizer; bitiş y koordinatını döner. */
function yazi(ctx: CanvasRenderingContext2D, metin: string, x: number, y: number, maxW: number, opt: { boyut: number; kalinlik?: number; renk: string; hiza?: CanvasTextAlign; maxSatir?: number; aralik?: number }) {
  if (!metin.trim()) return y;
  ctx.save();
  ctx.font = `${opt.kalinlik ?? 600} ${opt.boyut}px ${FONT}`;
  ctx.fillStyle = opt.renk;
  ctx.textAlign = opt.hiza ?? "left";
  ctx.textBaseline = "top";
  const aralik = opt.aralik ?? opt.boyut * 1.18;
  const ss = satirlar(ctx, metin, maxW, opt.maxSatir ?? 3);
  ss.forEach((s, i) => ctx.fillText(s, x, y + i * aralik));
  ctx.restore();
  return y + ss.length * aralik;
}

function yuvarlak(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function hap(ctx: CanvasRenderingContext2D, metin: string, x: number, y: number, boyut: number, zemin: string, renk: string, hiza: "left" | "center" = "left") {
  if (!metin.trim()) return;
  ctx.save();
  ctx.font = `600 ${boyut}px ${FONT}`;
  const pw = boyut * 0.9, ph = boyut * 0.5;
  const w = ctx.measureText(metin).width + pw * 2, h = boyut + ph * 2;
  const sx = hiza === "center" ? x - w / 2 : x;
  ctx.fillStyle = zemin;
  yuvarlak(ctx, sx, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = renk;
  ctx.textBaseline = "middle";
  ctx.fillText(metin, sx + pw, y + h / 2 + 1);
  ctx.restore();
}

function tikli(ctx: CanvasRenderingContext2D, metin: string, x: number, y: number, maxW: number, boyut: number, renk: string, vurgu: string) {
  const r = boyut * 0.55;
  ctx.save();
  ctx.fillStyle = vurgu;
  ctx.beginPath();
  ctx.arc(x + r, y + boyut * 0.6, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = Math.max(3, boyut * 0.1);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x + r * 0.55, y + boyut * 0.6);
  ctx.lineTo(x + r * 0.9, y + boyut * 0.6 + r * 0.35);
  ctx.lineTo(x + r * 1.5, y + boyut * 0.6 - r * 0.35);
  ctx.stroke();
  ctx.restore();
  return yazi(ctx, metin, x + r * 2 + boyut * 0.5, y, maxW - r * 2 - boyut * 0.5, { boyut, kalinlik: 500, renk, maxSatir: 2 });
}

// ── Şablonlar ───────────────────────────────────────────────────────────────
export function sablonCiz(t: SablonTanim, urun: HTMLCanvasElement, v: SablonVeri): HTMLCanvasElement {
  const { c, ctx } = tuval(t.w, t.h);
  const W = t.w, H = t.h;
  const maddeler = v.maddeler.filter(m => m.trim()).slice(0, 3);
  const koyuYazi = "#1d1d1f";

  if (t.tur === "g1") {
    // Pazar yeri ana görseli: saf beyaz fon, yalnızca ürün.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    urunYerlestir(ctx, urun, W * 0.1, H * 0.1, W * 0.8, H * 0.8);
    return c;
  }

  if (t.tur === "g2") {
    ctx.fillStyle = acik(v.renk, 0.92);
    ctx.fillRect(0, 0, W, H);
    let y = yazi(ctx, v.urunAdi, W / 2, 110, W - 160, { boyut: 68, kalinlik: 700, renk: koyuYazi, hiza: "center", maxSatir: 2 });
    hap(ctx, v.nominalMiktar, W / 2, y + 24, 38, v.renk, "#fff", "center");
    y += 130;
    const kartY = H - 110 - maddeler.length * 132;
    urunYerlestir(ctx, urun, W * 0.18, y, W * 0.64, Math.max(200, kartY - y - 60));
    maddeler.forEach((m, i) => {
      const ky = kartY + i * 132;
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0,0,0,0.06)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
      yuvarlak(ctx, 90, ky, W - 180, 108, 28);
      ctx.fill();
      ctx.restore();
      tikli(ctx, m, 126, ky + 30, W - 260, 42, koyuYazi, v.renk);
    });
    return c;
  }

  if (t.tur === "t3") {
    // Öne çıkan bileşenler: üstte başlık, ortada ürün, altta 3 bileşen kartı
    ctx.fillStyle = acik(v.renk, 0.92);
    ctx.fillRect(0, 0, W, H);
    yazi(ctx, "Öne çıkan bileşenler", W / 2, 100, W - 160, { boyut: 64, kalinlik: 700, renk: koyu(v.renk, 0.45), hiza: "center", maxSatir: 2 });
    const liste = v.bilesenler.slice(0, 3);
    const kartH = 190, bosluk = 28;
    const kartY = H - 90 - liste.length * (kartH + bosluk);
    urunYerlestir(ctx, urun, W * 0.25, 230, W * 0.5, Math.max(240, kartY - 290));
    liste.forEach((b, i) => {
      const ky = kartY + i * (kartH + bosluk);
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0,0,0,0.06)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
      yuvarlak(ctx, 90, ky, W - 180, kartH, 32);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.fillStyle = acik(v.renk, 0.8);
      ctx.beginPath(); ctx.arc(190, ky + kartH / 2, 58, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      yazi(ctx, b.ad.slice(0, 1).toLocaleUpperCase("tr-TR"), 190, ky + kartH / 2 - 34, 100, { boyut: 64, kalinlik: 700, renk: koyu(v.renk, 0.35), hiza: "center", maxSatir: 1 });
      const ty = yazi(ctx, b.ad, 290, ky + (b.aciklama ? 44 : 72), W - 420, { boyut: 46, kalinlik: 700, renk: koyuYazi, maxSatir: 1 });
      if (b.aciklama) yazi(ctx, b.aciklama, 290, ty + 8, W - 420, { boyut: 36, kalinlik: 400, renk: "#515154", maxSatir: 2 });
    });
    return c;
  }

  if (t.tur === "t4") {
    // Kullanım şekli: başlık, numaralı 3 adım, altta ürün
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = acik(v.renk, 0.9);
    ctx.fillRect(0, H * 0.58, W, H * 0.42);
    yazi(ctx, "Nasıl kullanılır?", 100, 110, W - 200, { boyut: 72, kalinlik: 700, renk: koyu(v.renk, 0.45), maxSatir: 1 });
    const adimlar = v.kullanim.slice(0, 3);
    let y = 270;
    adimlar.forEach((a, i) => {
      ctx.save();
      ctx.fillStyle = v.renk;
      ctx.beginPath(); ctx.arc(150, y + 46, 46, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      yazi(ctx, String(i + 1), 150, y + 18, 80, { boyut: 54, kalinlik: 700, renk: "#ffffff", hiza: "center", maxSatir: 1 });
      const son = yazi(ctx, a, 230, y + 14, W - 330, { boyut: 46, kalinlik: 500, renk: koyuYazi, maxSatir: 2 });
      y = Math.max(son, y + 92) + 56;
    });
    urunYerlestir(ctx, urun, W * 0.2, Math.max(y + 40, H * 0.5), W * 0.6, H - Math.max(y + 40, H * 0.5) - 110);
    return c;
  }

  if (t.tur === "t5") {
    // İçindekiler ve ölçü: üstte ürün + ad + miktar, altta INCI kartı
    ctx.fillStyle = acik(v.renk, 0.93);
    ctx.fillRect(0, 0, W, H);
    urunYerlestir(ctx, urun, 90, 110, W * 0.42, H * 0.46);
    let y = 230;
    y = yazi(ctx, v.urunAdi, W * 0.52, y, W * 0.4, { boyut: 52, kalinlik: 700, renk: koyuYazi, maxSatir: 4 });
    if (v.nominalMiktar) {
      ctx.save();
      ctx.font = `700 96px ${FONT}`;
      ctx.fillStyle = koyu(v.renk, 0.35);
      ctx.textBaseline = "top";
      ctx.fillText(v.nominalMiktar, W * 0.52, y + 40);
      ctx.restore();
      yazi(ctx, "Net miktar", W * 0.52, y + 150, W * 0.4, { boyut: 32, kalinlik: 500, renk: "#6e6e73", maxSatir: 1 });
    }
    const kartY = H * 0.6;
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.06)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
    yuvarlak(ctx, 80, kartY, W - 160, H - kartY - 90, 32);
    ctx.fill();
    ctx.restore();
    yazi(ctx, v.inci ? "İçindekiler (INCI)" : "Öne çıkanlar", 130, kartY + 50, W - 260, { boyut: 42, kalinlik: 700, renk: koyu(v.renk, 0.4), maxSatir: 1 });
    if (v.inci) yazi(ctx, v.inci, 130, kartY + 125, W - 260, { boyut: 29, kalinlik: 400, renk: "#3a3a3c", maxSatir: 16, aralik: 40 });
    else maddeler.forEach((m, i) => tikli(ctx, m, 130, kartY + 135 + i * 80, W - 260, 38, koyuYazi, v.renk));
    return c;
  }

  if (t.tur === "g3") {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, acik(v.renk, 0.82));
    g.addColorStop(1, "#ffffff");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    urunYerlestir(ctx, urun, W * 0.5, H * 0.12, W * 0.44, H * 0.76);
    const solW = W * 0.44;
    let y = H * 0.2;
    y = yazi(ctx, v.slogan || v.urunAdi, 72, y, solW, { boyut: 64, kalinlik: 700, renk: koyu(v.renk, 0.45), maxSatir: 4 });
    if (v.slogan) y = yazi(ctx, v.urunAdi, 72, y + 28, solW, { boyut: 34, kalinlik: 500, renk: "#424245", maxSatir: 3 });
    hap(ctx, v.nominalMiktar, 72, y + 32, 30, v.renk, "#fff");
    return c;
  }

  // g4 — hikâye
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, acik(v.renk, 0.75));
  g.addColorStop(0.55, acik(v.renk, 0.93));
  g.addColorStop(1, "#ffffff");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const ustY = yazi(ctx, v.slogan || v.urunAdi, W / 2, 190, W - 160, { boyut: 76, kalinlik: 700, renk: koyu(v.renk, 0.45), hiza: "center", maxSatir: 3 });
  const altBas = H - 230 - maddeler.length * 96;
  const urunAlt = urunYerlestir(ctx, urun, W * 0.16, ustY + 70, W * 0.68, Math.max(300, altBas - ustY - 220));
  let y = yazi(ctx, v.urunAdi, W / 2, urunAlt + 70, W - 160, { boyut: 44, kalinlik: 600, renk: koyuYazi, hiza: "center", maxSatir: 2 });
  hap(ctx, v.nominalMiktar, W / 2, y + 20, 34, v.renk, "#fff", "center");
  y = Math.max(y + 120, altBas);
  maddeler.forEach((m, i) => tikli(ctx, m, 150, y + i * 96, W - 300, 40, koyuYazi, v.renk));
  return c;
}

export function canvasBlob(c: HTMLCanvasElement, mime: string, kalite = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error("Görsel oluşturulamadı."))), mime, kalite));
}
