import type { ProjeDurum } from "@/lib/projeTypes";
import styles from "./projeler.module.css";

export const durumTone: Record<ProjeDurum, string> = {
  "Yeni": styles.toneYeni,
  "Devam Ediyor": styles.toneDevam,
  "Tamamlandı": styles.toneTamam,
};
