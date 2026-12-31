"use client";

import { useEffect, useRef } from "react";
import { ean13Coz } from "@/lib/sesliAsistan/ean13";
import type { AsistanOturumu } from "@/lib/sesliAsistan/oturum";
import styles from "./asistan.module.css";

type Algilayici = { detect(kaynak: CanvasImageSource): Promise<{ rawValue: string }[]> };
type AlgilayiciSinifi = { new (ayar: { formats: string[] }): Algilayici; getSupportedFormats(): Promise<string[]> };

const ARALIK_MS = 120;
const SURE_MS = 30_000;

async function yerlesikAlgilayici(): Promise<Algilayici | null> {
  const Sinif = (window as unknown as { BarcodeDetector?: AlgilayiciSinifi }).BarcodeDetector;
  try {
    return Sinif && (await Sinif.getSupportedFormats()).includes("ean_13") ? new Sinif({ formats: ["ean_13"] }) : null;
  } catch { return null; }
}

/** Android'de yerleşik algılayıcıyı, iPhone'da kendi EAN-13 çözücümüzü kullanır. Görüntü cihazdan çıkmaz. */
export default function BarkodOkuyucu({ oturum }: { oturum: AsistanOturumu }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let etkin = true, akis: MediaStream | null = null, sayac: ReturnType<typeof setTimeout> | undefined, onceki = "";
    const tuval = document.createElement("canvas");
    const cizim = tuval.getContext("2d", { willReadFrequently: true });

    const kareOku = (video: HTMLVideoElement): string => {
      if (!cizim || !video.videoWidth) return "";
      const kw = video.videoWidth * 0.94, kh = video.videoHeight * 0.6;
      const w = Math.min(960, Math.round(kw)), h = Math.round((kh * w) / kw);
      if (tuval.width !== w || tuval.height !== h) { tuval.width = w; tuval.height = h; }
      cizim.drawImage(video, (video.videoWidth - kw) / 2, (video.videoHeight - kh) / 2, kw, kh, 0, 0, w, h);
      const kod = ean13Coz(cizim.getImageData(0, 0, w, h).data, w, h) ?? "";
      const onaylandi = kod !== "" && kod === onceki; // art arda iki aynı okuma
      if (kod) onceki = kod;
      return onaylandi ? kod : "";
    };

    (async () => {
      try {
        const yeni = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (!etkin) return yeni.getTracks().forEach(t => t.stop());
        akis = yeni;
        const video = videoRef.current!;
        video.srcObject = akis;
        await video.play();
      } catch {
        if (etkin) oturum.barkodVazgec("Kameraya erişemedim. Stok kodunu söyleyebilirsin.");
        return;
      }
      let algilayici = await yerlesikAlgilayici();
      const bitis = Date.now() + SURE_MS;
      const tara = async () => {
        const video = videoRef.current;
        if (!etkin || !video) return;
        let kod = "";
        if (algilayici) {
          try { kod = (await algilayici.detect(video))[0]?.rawValue ?? ""; } catch { algilayici = null; }
        } else kod = kareOku(video);
        if (!etkin) return;
        if (kod) return oturum.barkodOkundu(kod);
        if (Date.now() > bitis) return oturum.barkodVazgec("Barkodu okuyamadım. Stok kodunu söyleyebilirsin.");
        sayac = setTimeout(tara, ARALIK_MS);
      };
      void tara();
    })();

    return () => { etkin = false; clearTimeout(sayac); akis?.getTracks().forEach(t => t.stop()); };
  }, [oturum]);

  return (
    <div className={styles.kamera}>
      <video ref={videoRef} playsInline muted />
      <span className={styles.nisan} aria-hidden="true" />
    </div>
  );
}
