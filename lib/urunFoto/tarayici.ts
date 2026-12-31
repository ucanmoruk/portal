// Fotoğraf işlemlerinin tarayıcı tarafı. Ürün fotoğrafı telefonda işlenir, sunucuya bitmiş hâli gider.
import { ean13Coz } from "@/lib/sesliAsistan/ean13";
import { katalogIscisi } from "./isci";
import { beyazZemineAl } from "./katalog";

const KATALOG_BOYU = 1200;
const URUN_PAYI = 0.84; // ürünün karede kaplayacağı en büyük oran
const EN_COK_BUYUTME = 1.5;

function tuvalAc(w: number, h: number) {
  const tuval = document.createElement("canvas");
  tuval.width = w; tuval.height = h;
  const cizim = tuval.getContext("2d", { willReadFrequently: true });
  if (!cizim) throw new Error("Fotoğraf işlenemedi.");
  cizim.imageSmoothingQuality = "high";
  return { tuval, cizim };
}

/** Kaynağı, uzun kenarı `sinir` pikseli geçmeyecek biçimde tuvale çizer. */
export function tuvaleCiz(kaynak: CanvasImageSource, w: number, h: number, sinir: number): HTMLCanvasElement {
  const oran = Math.min(1, sinir / Math.max(w, h));
  const { tuval, cizim } = tuvalAc(Math.max(1, Math.round(w * oran)), Math.max(1, Math.round(h * oran)));
  cizim.drawImage(kaynak, 0, 0, tuval.width, tuval.height);
  return tuval;
}

export async function dosyadanTuval(dosya: File, sinir: number): Promise<HTMLCanvasElement> {
  const resim = await createImageBitmap(dosya).catch(() => { throw new Error("Bu dosya açılamadı. JPG, PNG veya WebP bir fotoğraf seçin."); });
  try { return tuvaleCiz(resim, resim.width, resim.height, sinir); } finally { resim.close(); }
}

export function jpegYap(tuval: HTMLCanvasElement, kalite = 0.88): Promise<Blob> {
  return new Promise((tamam, hata) => tuval.toBlob(b => (b ? tamam(b) : hata(new Error("Fotoğraf hazırlanamadı."))), "image/jpeg", kalite));
}

type Algilayici = new (ayar?: { formats: string[] }) => { detect(kaynak: CanvasImageSource): Promise<{ rawValue: string }[]> };

/** Barkodu çizgilerinden çözer. Yerleşik algılayıcı yoksa (iPhone) yalnızca EAN-13 okunur; bulunamazsa boş döner. */
export async function barkodlariOku(tuval: HTMLCanvasElement): Promise<string[]> {
  const Sinif = (window as unknown as { BarcodeDetector?: Algilayici }).BarcodeDetector;
  if (Sinif) {
    try {
      const kodlar = (await new Sinif().detect(tuval)).map(k => k.rawValue.trim()).filter(Boolean);
      if (kodlar.length) return [...new Set(kodlar)].slice(0, 5);
    } catch { /* desteklenmiyor: aşağıdaki çözücüyle devam */ }
  }
  const { data } = tuval.getContext("2d")!.getImageData(0, 0, tuval.width, tuval.height);
  const kod = ean13Coz(data, tuval.width, tuval.height);
  return kod ? [kod] : [];
}

type Sonuc = ReturnType<typeof beyazZemineAl>;

function arkaPlandaIsle(rgba: Uint8ClampedArray, w: number, h: number): Promise<Sonuc> {
  return new Promise((tamam, hata) => {
    const isci = katalogIscisi();
    isci.onmessage = olay => { isci.terminate(); tamam(olay.data as Sonuc); };
    isci.onerror = olay => { isci.terminate(); hata(olay); };
    isci.postMessage({ rgba, w, h });
  });
}

/** Ürünü beyaz zemine alıp 1200×1200 karede ortalar. Ürün ayrılamazsa null döner. */
export async function katalogFotosu(tuval: HTMLCanvasElement): Promise<Blob | null> {
  const { width: w, height: h } = tuval, { data } = tuval.getContext("2d")!.getImageData(0, 0, w, h);
  let sonuc: Sonuc;
  try { sonuc = await arkaPlandaIsle(data, w, h); } catch { sonuc = beyazZemineAl(data, w, h); }
  if (!sonuc) return null;
  const { kutu } = sonuc, ara = tuvalAc(w, h), kare = tuvalAc(KATALOG_BOYU, KATALOG_BOYU);
  ara.cizim.putImageData(new ImageData(sonuc.rgba, w, h), 0, 0);
  const oran = Math.min(EN_COK_BUYUTME, (KATALOG_BOYU * URUN_PAYI) / Math.max(kutu.w, kutu.h));
  const gw = kutu.w * oran, gh = kutu.h * oran;
  kare.cizim.fillStyle = "#fff";
  kare.cizim.fillRect(0, 0, KATALOG_BOYU, KATALOG_BOYU);
  kare.cizim.drawImage(ara.tuval, kutu.x, kutu.y, kutu.w, kutu.h, (KATALOG_BOYU - gw) / 2, (KATALOG_BOYU - gh) / 2, gw, gh);
  return jpegYap(kare.tuval, 0.9);
}
