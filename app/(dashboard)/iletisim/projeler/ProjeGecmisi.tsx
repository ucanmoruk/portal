"use client";

import { useEffect, useState } from "react";
import tableStyles from "@/app/styles/table.module.css";
import { formatZaman, PROJE_ISLEMLERI, type ProjeBolum, type ProjeGecmis, type ProjeGecmisKaydi, type ProjeKatki } from "@/lib/projeTypes";
import { errorMessage, projeApi } from "./projeApi";
import SurumModal from "./SurumModal";
import styles from "./projeler.module.css";

export type GecmisFiltre = { kullanici: string; bolum: number };

export default function ProjeGecmisi({ projeId, bolumler, katkilar, filtre, reload, onFiltre, onRestored }: {
  projeId: number;
  bolumler: ProjeBolum[];
  katkilar: ProjeKatki[];
  filtre: GecmisFiltre;
  /** Artınca geçmiş yeniden okunur */
  reload: number;
  onFiltre: (filtre: GecmisFiltre) => void;
  onRestored: () => void;
}) {
  const [gecmis, setGecmis] = useState<ProjeGecmis | null>(null);
  const [error, setError] = useState("");
  const [sayfa, setSayfa] = useState({ filtre, page: 1 });
  const [incelenen, setIncelenen] = useState<ProjeGecmisKaydi | null>(null);

  // Filtre değişince ilk sayfadan başlanır.
  const page = sayfa.filtre === filtre ? sayfa.page : 1;
  const query = new URLSearchParams({ kullanici: filtre.kullanici, bolum: String(filtre.bolum || ""), page: String(page) }).toString();

  useEffect(() => {
    const controller = new AbortController();
    projeApi<ProjeGecmis>(`/${projeId}/gecmis?${query}`, { signal: controller.signal })
      .then(data => { setGecmis(data); setError(""); })
      .catch(e => { if (!controller.signal.aborted) setError(errorMessage(e)); });
    return () => controller.abort();
  }, [projeId, query, reload]);

  const filtreAktif = Boolean(filtre.kullanici || filtre.bolum);
  const silinmisBolum = filtre.bolum > 0 && !bolumler.some(bolum => bolum.id === filtre.bolum);

  return (
    <div className={styles.gecmis}>
      <div className={styles.filters}>
        <select className={styles.field} aria-label="Kişi" value={filtre.kullanici} onChange={e => onFiltre({ ...filtre, kullanici: e.target.value })}>
          <option value="">Tüm kişiler</option>
          {katkilar.map(katki => <option key={katki.ad} value={katki.ad}>{katki.ad} ({katki.adet})</option>)}
        </select>
        <select className={styles.field} aria-label="Bölüm" value={filtre.bolum} onChange={e => onFiltre({ ...filtre, bolum: Number(e.target.value) })}>
          <option value={0}>Tüm bölümler</option>
          {bolumler.map(bolum => <option key={bolum.id} value={bolum.id}>{bolum.baslik}</option>)}
          {silinmisBolum && <option value={filtre.bolum}>Silinmiş bölüm</option>}
        </select>
        {gecmis && <span className={tableStyles.totalCount}>{gecmis.total} kayıt</span>}
        {filtreAktif && <button type="button" className={tableStyles.filterBadge} onClick={() => onFiltre({ kullanici: "", bolum: 0 })}>Filtreleri temizle</button>}
      </div>

      {error && <div className={tableStyles.formError} role="alert">{error}</div>}
      {!gecmis ? !error && <p role="status" className={styles.subText}>Geçmiş yükleniyor…</p> : gecmis.data.length === 0 ? (
        <p className={styles.sectionEmpty}>Filtrelere uyan kayıt yok.</p>
      ) : (
        <ol className={styles.gecmisListe}>
          {gecmis.data.map(kayit => (
            <li key={kayit.id}>
              <time dateTime={kayit.tarih}>{formatZaman(kayit.tarih)}</time>
              <div>
                <p><strong>{kayit.kullaniciAd}</strong>{kayit.bolumBaslik && <>, <b>{kayit.bolumBaslik}</b></>} {PROJE_ISLEMLERI[kayit.islem] ?? kayit.islem}</p>
                {kayit.degisiklikler.map(d => <p key={d.alan} className={styles.degisiklik}>{d.alan}: {d.onceki ? <del>{d.onceki}</del> : "boş"} → {d.yeni ? <ins>{d.yeni}</ins> : "boş"}</p>)}
              </div>
              {kayit.surumVar && <button type="button" className={styles.ghostButton} onClick={() => setIncelenen(kayit)}>İncele</button>}
            </li>
          ))}
        </ol>
      )}

      {gecmis && gecmis.totalPages > 1 && (
        <div className={tableStyles.pagination}>
          <button type="button" className={tableStyles.pageBtn} disabled={gecmis.page <= 1} onClick={() => setSayfa({ filtre, page: gecmis.page - 1 })}>Önceki</button>
          <span className={tableStyles.pageInfo}>{gecmis.page} / {gecmis.totalPages}</span>
          <button type="button" className={tableStyles.pageBtn} disabled={gecmis.page >= gecmis.totalPages} onClick={() => setSayfa({ filtre, page: gecmis.page + 1 })}>Sonraki</button>
        </div>
      )}

      {incelenen && <SurumModal projeId={projeId} gecmisId={incelenen.id} guncel={bolumler} onClose={() => setIncelenen(null)} onRestored={() => { setIncelenen(null); onRestored(); }} />}
    </div>
  );
}
