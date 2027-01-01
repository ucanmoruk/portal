"use client";

import { useEffect, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import tableStyles from "@/app/styles/table.module.css";
import { formatZaman, type ProjeBolum, type ProjeSurumDetay } from "@/lib/projeTypes";
import { errorMessage, projeApi } from "./projeApi";
import { htmlMetni, metinFark } from "./metinFark";
import { ProjeIcerik } from "./ProjeEditor";
import { Modal } from "./ProjeModals";
import styles from "./projeler.module.css";

function Farklar({ detay: { surum, onceki } }: { detay: ProjeSurumDetay }) {
  const parcalar = useMemo(() => (onceki ? metinFark(htmlMetni(onceki.icerik), htmlMetni(surum.icerik)) : []), [onceki, surum]);
  if (parcalar.every(parca => parca.tur === "ayni")) {
    return <p className={styles.sectionEmpty}>{onceki?.icerik === surum.icerik ? "Bölüm metni değişmedi." : "Metin aynı; yalnızca biçim veya görsel düzeni değişti."}</p>;
  }
  return (
    <div className={styles.fark}>
      {parcalar.map((parca, i) => parca.tur === "eklendi" ? <ins key={i}>{parca.metin}</ins> : parca.tur === "silindi" ? <del key={i}>{parca.metin}</del> : <span key={i}>{parca.metin}</span>)}
    </div>
  );
}

/** Bir katkının içeriği: önceki sürüme göre farkı ve bölümün o andaki tam hâli. */
export default function SurumModal({ projeId, gecmisId, guncel, onClose, onRestored }: {
  projeId: number; gecmisId: number; guncel: ProjeBolum[]; onClose: () => void; onRestored: () => void;
}) {
  const [detay, setDetay] = useState<ProjeSurumDetay | null>(null);
  const [gorunum, setGorunum] = useState<"fark" | "metin">("fark");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    projeApi<ProjeSurumDetay>(`/${projeId}/gecmis/${gecmisId}`, { signal: controller.signal })
      .then(setDetay)
      .catch(e => { if (!controller.signal.aborted) setError(errorMessage(e)); });
    return () => controller.abort();
  }, [projeId, gecmisId]);

  async function restore() {
    setBusy(true);
    setError("");
    try {
      await projeApi(`/${projeId}/gecmis/${gecmisId}`, { method: "POST" });
      onRestored();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  const farkVar = Boolean(detay?.onceki) && detay?.kayit.islem !== "bolum-silindi";
  const simdiki = guncel.find(bolum => bolum.id === detay?.kayit.bolumId);
  const ayni = simdiki && detay && simdiki.baslik === detay.surum.baslik && simdiki.icerik === detay.surum.icerik;

  return (
    <Modal title={detay?.surum.baslik || "Bölüm sürümü"} width="lg" busy={busy} onClose={onClose}>
      <div className={tableStyles.modalBody}>
        {error && <div className={tableStyles.formError} role="alert">{error}</div>}
        {!detay ? !error && <p role="status" className={styles.subText}>Yükleniyor…</p> : <>
          <div className={styles.surumUst}>
            <span><strong>{detay.kayit.kullaniciAd}</strong> · {formatZaman(detay.kayit.tarih)}</span>
            {farkVar && <div className={styles.segment}>
              <button type="button" aria-pressed={gorunum === "fark"} onClick={() => setGorunum("fark")}>Değişiklikler</button>
              <button type="button" aria-pressed={gorunum === "metin"} onClick={() => setGorunum("metin")}>Tam metin</button>
            </div>}
          </div>
          <div className={styles.surumKutu}>
            {farkVar && gorunum === "fark" ? <Farklar detay={detay} />
              : detay.surum.icerik ? <ProjeIcerik html={detay.surum.icerik} /> : <p className={styles.sectionEmpty}>Bu sürümde içerik yok.</p>}
          </div>
        </>}
      </div>
      <div className={tableStyles.modalFooter}>
        {detay && <span className={styles.surumNot}>{ayni ? "Bölümün güncel hâli bu sürüm." : simdiki ? "Geri yüklerseniz şimdiki hâli de geçmişte kalır." : "Bölüm silinmiş; geri yüklerseniz sona eklenir."}</span>}
        <button type="button" className={tableStyles.cancelBtn} disabled={busy} onClick={onClose}>Kapat</button>
        {detay && !ayni && <button type="button" className={`${tableStyles.saveBtn} ${styles.iconText}`} disabled={busy} onClick={() => void restore()}><RotateCcw size={15} />{busy ? "Yükleniyor..." : "Bu sürümü geri yükle"}</button>}
      </div>
    </Modal>
  );
}
