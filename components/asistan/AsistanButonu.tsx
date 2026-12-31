"use client";

import { useEffect, useState } from "react";
import { AsistanOturumu } from "@/lib/sesliAsistan/oturum";
import SesliAsistan from "./SesliAsistan";
import styles from "./asistan.module.css";

/** Mobil ekranda robotu açan tek düğme. Yetki denetimi layout'ta ve API'de yapılır. */
export default function AsistanButonu({ ad }: { ad: string }) {
  const [oturum, setOturum] = useState<AsistanOturumu | null>(null);
  useEffect(() => () => oturum?.kapat(), [oturum]);

  function ac() {
    const yeni = new AsistanOturumu(() => setOturum(null), ad);
    yeni.baslat(); // dokunma olayının içinde kalmalı (iPhone mikrofon/ses izni)
    setOturum(yeni);
  }

  return (
    <>
      <div className={styles.dugmeBosluk} aria-hidden="true" />
      <button type="button" className={styles.dugme} onClick={ac} aria-label="Sesli asistanı aç">
        <span className={styles.miniGozler} aria-hidden="true"><i /><i /></span>
        <span className={styles.miniAgiz} aria-hidden="true" />
      </button>
      {oturum && <SesliAsistan oturum={oturum} />}
    </>
  );
}
