import type { Duygu } from "@/lib/sesliAsistan/diyalog";
import type { Durum } from "@/lib/sesliAsistan/oturum";
import styles from "./asistan.module.css";

function Agiz({ durum, duygu }: { durum: Durum; duygu: Duygu }) {
  if (durum === "konusuyor") return <rect className={styles.konusanAgiz} x="36" y="14" width="48" height="32" rx="16" />;
  if (durum === "duyuyor") return <ellipse cx="60" cy="30" rx="9" ry="11" />;
  if (durum === "dusunuyor") return <path className={styles.dusunenAgiz} d="M46 30H74" />;
  if (durum === "uyuyor" || durum === "kapaniyor" || durum === "barkod") return <path d="M48 30H72" />;
  if (duygu === "mutlu") return <path className={styles.doluAgiz} d="M30 16H90Q87 50 60 50Q33 50 30 16Z" />;
  if (duygu === "uzgun") return <path d="M36 40Q60 20 84 40" />;
  if (duygu === "soru") return <path d="M40 32Q50 22 60 30T80 28" />;
  return <path d="M32 22Q60 46 88 22" />;
}

export default function RobotYuzu({ durum, duygu }: { durum: Durum; duygu: Duygu }) {
  return (
    <span className={styles.yuz} data-durum={durum} data-duygu={duygu} aria-hidden="true">
      <span className={styles.gozler}>
        <span className={styles.goz} />
        <span className={styles.goz} />
      </span>
      <svg className={styles.agiz} viewBox="0 0 120 60"><Agiz durum={durum} duygu={duygu} /></svg>
    </span>
  );
}
