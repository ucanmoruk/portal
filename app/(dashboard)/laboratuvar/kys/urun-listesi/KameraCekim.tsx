"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImageUp } from "lucide-react";
import { dosyadanTuval, tuvaleCiz } from "@/lib/urunFoto/tarayici";
import styles from "./urunEkleAi.module.css";

/** Arka kamerayı açar, çekilen kareyi tuval olarak verir. Kamera açılamazsa dosya seçimiyle çalışır. */
export default function KameraCekim({ ipucu, sinir, onFoto }: { ipucu: string; sinir: number; onFoto: (tuval: HTMLCanvasElement) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [durum, setDurum] = useState<"aciliyor" | "hazir" | "yok">("aciliyor");
  const [hata, setHata] = useState("");

  useEffect(() => {
    let etkin = true, akis: MediaStream | null = null;
    (async () => {
      try {
        const yeni = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1440 } } });
        if (!etkin) return yeni.getTracks().forEach(t => t.stop());
        akis = yeni;
        const video = videoRef.current!;
        video.srcObject = yeni;
        await video.play();
        if (etkin) setDurum("hazir");
      } catch { if (etkin) setDurum("yok"); }
    })();
    return () => { etkin = false; akis?.getTracks().forEach(t => t.stop()); };
  }, []);

  function cek() {
    const video = videoRef.current;
    if (video?.videoWidth) onFoto(tuvaleCiz(video, video.videoWidth, video.videoHeight, sinir));
  }

  async function sec(dosya?: File) {
    if (!dosya) return;
    setHata("");
    try { onFoto(await dosyadanTuval(dosya, sinir)); }
    catch (e) { setHata((e as Error).message); }
  }

  return <div className={styles.cekim}>
    <div className={styles.kamera} hidden={durum === "yok"}>
      <video ref={videoRef} playsInline muted aria-label="Kamera görüntüsü" />
      {durum === "hazir" ? <span className={styles.nisan} aria-hidden="true" /> : <p>Kamera açılıyor…</p>}
    </div>
    {durum === "yok" && <p className={styles.uyari} role="status">Kameraya erişilemedi. Tarayıcıda kamera iznini açın ya da fotoğraf seçin.</p>}
    {hata && <p className={styles.hata} role="alert">{hata}</p>}
    {durum !== "yok" && <p className={styles.ipucu}>{ipucu}</p>}
    <div className={styles.dugmeler}>
      <label className={styles.ikincil}>
        <ImageUp size={17} aria-hidden="true" />Fotoğraf seç
        <input type="file" accept="image/*" onChange={e => { void sec(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {durum !== "yok" && <button type="button" className={styles.birincil} disabled={durum !== "hazir"} onClick={cek}><Camera size={17} aria-hidden="true" />Çek</button>}
    </div>
  </div>;
}
