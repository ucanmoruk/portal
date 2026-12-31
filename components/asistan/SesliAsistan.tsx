"use client";

import { FileText, ScanBarcode, X } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { ASISTAN_ADI } from "@/lib/sesliAsistan/isim";
import type { AsistanOturumu } from "@/lib/sesliAsistan/oturum";
import BarkodOkuyucu from "./BarkodOkuyucu";
import RobotYuzu from "./RobotYuzu";
import styles from "./asistan.module.css";

const sayi = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 4 });
function zamanYaz(zaman: string) {
  const m = zaman.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}` : zaman;
}

export default function SesliAsistan({ oturum }: { oturum: AsistanOturumu }) {
  const g = useSyncExternalStore(oturum.abone, oturum.oku, oturum.oku);
  const kutuRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const kutu = kutuRef.current;
    if (kutu && !kutu.open) { kutu.showModal(); kutu.focus(); }
  }, []);

  // Sekme gizlenince mikrofon bırakılsın, dönünce robot yeniden adını beklesin.
  useEffect(() => {
    const degisti = () => { if (document.hidden) oturum.sekmeGizlendi(); else oturum.sekmeGorundu(); };
    document.addEventListener("visibilitychange", degisti);
    return () => document.removeEventListener("visibilitychange", degisti);
  }, [oturum]);

  // Dinlerken ekran açık kalsın; mikrofon da kapandıysa telefon kendi kendine kilitlenebilsin.
  const derinUyku = g.durum === "uyuyor" && !g.adiBekliyor;
  useEffect(() => {
    if (derinUyku) return;
    let kilit: WakeLockSentinel | null = null, etkin = true;
    const kilitle = async () => {
      try {
        const yeni = await navigator.wakeLock?.request("screen");
        if (etkin) kilit = yeni ?? null; else void yeni?.release();
      } catch { /* pil tasarrufu modunda reddedilebilir */ }
    };
    void kilitle();
    return () => { etkin = false; void kilit?.release(); };
  }, [derinUyku]);

  // El tipi (USB/Bluetooth) barkod okuyucular klavye gibi yazıp Enter'a basar.
  useEffect(() => {
    let tampon = "", sonTus = 0;
    const tus = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const simdi = Date.now();
      if (simdi - sonTus > 300) tampon = "";
      sonTus = simdi;
      if (/^\d$/.test(e.key)) tampon += e.key;
      else if (e.key === "Enter" && /^\d{8,14}$/.test(tampon)) { e.preventDefault(); oturum.barkodOkundu(tampon); tampon = ""; }
    };
    document.addEventListener("keydown", tus, true);
    return () => document.removeEventListener("keydown", tus, true);
  }, [oturum]);

  const taraniyor = g.durum === "barkod";
  return (
    <dialog ref={kutuRef} className={styles.ekran} data-durum={g.durum} aria-label="Sesli asistan" tabIndex={-1}
      onCancel={e => { e.preventDefault(); oturum.kapat(); }}>
      <button type="button" className={styles.kapat} onClick={() => oturum.kapat()} aria-label="Asistanı kapat"><X size={22} /></button>

      <div className={styles.sahne} data-taraniyor={taraniyor || undefined}>
        <button type="button" className={styles.yuzDugmesi} onClick={() => oturum.uyan()} aria-label="Dinlemeyi yeniden başlat">
          <RobotYuzu durum={g.durum} duygu={g.duygu} />
        </button>
        {taraniyor && <BarkodOkuyucu oturum={oturum} />}
      </div>

      <div className={styles.metin}>
        <p className={styles.duyulan}>
          {g.duyulan ? `“${g.duyulan}”` : g.durum === "uyuyor" && (g.adiBekliyor ? `Uyandırmak için “${ASISTAN_ADI}” de ya da yüzüme dokun` : "Uyandırmak için yüzüme dokun")}
        </p>
        <p className={styles.mesaj} data-uzun={g.mesaj.length > 160 || undefined} role="status">{g.mesaj}</p>
        {g.kaynak && (
          <a className={styles.kaynak} href={`/laboratuvar/kys/dokuman-yonetimi/${g.kaynak.id}`} target="_blank" rel="noopener">
            <FileText size={22} aria-hidden="true" />
            <span>
              <strong>{g.kaynak.kod} {g.kaynak.baslik}</strong>
              <span>{[!g.kaynak.yayinda && "Yayında değil", g.kaynak.bolum].filter(Boolean).join(" · ") || "Dokümanı aç"}</span>
            </span>
          </a>
        )}
        {g.islem && (
          <p className={styles.fis}>
            <strong>−{sayi(g.islem.miktar)} {g.islem.birim}</strong>
            <span>{g.islem.kod}</span>
            <span>{zamanYaz(g.islem.zaman)}</span>
          </p>
        )}
      </div>

      <div className={styles.alt}>
        {g.yaziGerekli && (
          <form className={styles.yazi} onSubmit={e => {
            e.preventDefault();
            const alan = e.currentTarget.elements.namedItem("komut") as HTMLInputElement;
            oturum.yaz(alan.value);
            alan.value = "";
          }}>
            <input name="komut" aria-label="Komut" placeholder="SF2 3 tane aldım" autoComplete="off" enterKeyHint="send" />
            <button type="submit">Gönder</button>
          </form>
        )}
        <button type="button" className={styles.barkodDugmesi} disabled={g.durum === "dusunuyor"}
          onClick={() => (taraniyor ? oturum.barkodVazgec() : oturum.barkodAc())}>
          <ScanBarcode size={20} aria-hidden="true" />{taraniyor ? "Taramayı bırak" : "Barkod okut"}
        </button>
      </div>
    </dialog>
  );
}
