"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, History, PenLine, Trash2 } from "lucide-react";
import tableStyles from "@/app/styles/table.module.css";
import { formatZaman, type ProjeBolum } from "@/lib/projeTypes";
import { errorMessage, projeApi } from "./projeApi";
import ProjeEditor, { ProjeIcerik } from "./ProjeEditor";
import styles from "./projeler.module.css";

type Props = {
  projeId: number;
  /** null → henüz kaydedilmemiş yeni bölüm */
  bolum: ProjeBolum | null;
  ilk?: boolean;
  son?: boolean;
  siralaniyor?: boolean;
  onSaved: (bolum: ProjeBolum) => void;
  onDirty: (dirty: boolean) => void;
  onDiscard?: () => void;
  onMove?: (yon: -1 | 1) => void;
  onDelete?: () => void;
  onHistory?: () => void;
};

export default function BolumKarti({ projeId, bolum, ilk, son, siralaniyor, onSaved, onDirty, onDiscard, onMove, onDelete, onHistory }: Props) {
  const [editing, setEditing] = useState(!bolum);
  const [baslik, setBaslik] = useState(bolum?.baslik ?? "");
  const [icerik, setIcerik] = useState(bolum?.icerik ?? "");
  const [icerikDegisti, setIcerikDegisti] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [error, setError] = useState("");

  const dirty = editing && (icerikDegisti || baslik !== (bolum?.baslik ?? ""));
  useEffect(() => { onDirty(dirty); }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirty(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  function startEditing() {
    setBaslik(bolum?.baslik ?? "");
    setIcerik(bolum?.icerik ?? "");
    setIcerikDegisti(false);
    setError("");
    setEditing(true);
  }

  function cancel() {
    if (dirty && !window.confirm("Kaydedilmemiş değişiklikler silinsin mi?")) return;
    if (!bolum) onDiscard?.();
    else setEditing(false);
  }

  async function save() {
    if (!baslik.trim()) { setError("Bölüm başlığı zorunludur."); return; }
    setSaving(true);
    setError("");
    try {
      const { data } = await projeApi<{ data: ProjeBolum }>(`/${projeId}/bolumler${bolum ? `/${bolum.id}` : ""}`, {
        method: bolum ? "PUT" : "POST", json: { baslik, icerik },
      });
      setEditing(false);
      onSaved(data);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function uploadImage(file: File) {
    const body = new FormData();
    body.set("file", file);
    return (await projeApi<{ url: string }>(`/${projeId}/gorseller`, { method: "POST", body })).url;
  }

  if (editing) {
    return (
      <section id={bolum ? `bolum-${bolum.id}` : "yeni-bolum"} className={`${styles.section} ${styles.sectionEditing}`} aria-label={bolum ? `${bolum.baslik} bölümünü düzenle` : "Yeni bölüm"}>
        <input className={styles.titleInput} autoFocus maxLength={260} placeholder="Bölüm başlığı" aria-label="Bölüm başlığı" disabled={saving} value={baslik} onChange={e => setBaslik(e.target.value)} />
        <ProjeEditor initialHtml={icerik} disabled={saving} uploadImage={uploadImage}
          onUploading={busy => setUploads(n => n + (busy ? 1 : -1))}
          onChange={html => { setIcerik(html); setIcerikDegisti(true); }} />
        {error && <div className={`${tableStyles.formError} ${styles.sectionError}`} role="alert">{error}</div>}
        <footer className={styles.sectionFooter}>
          <span>Görselleri yapıştırabilir veya sürükleyip bırakabilirsiniz · en fazla 5 MB</span>
          <button type="button" className={tableStyles.cancelBtn} disabled={saving} onClick={cancel}>Vazgeç</button>
          <button type="button" className={tableStyles.saveBtn} disabled={saving || uploads > 0} onClick={() => void save()}>{saving ? "Kaydediliyor..." : "Kaydet"}</button>
        </footer>
      </section>
    );
  }

  if (!bolum) return null;
  return (
    <section id={`bolum-${bolum.id}`} className={styles.section} aria-labelledby={`bolum-baslik-${bolum.id}`}>
      <header className={styles.sectionHeader}>
        <div>
          <h2 id={`bolum-baslik-${bolum.id}`}>{bolum.baslik}</h2>
          <span className={styles.subText}>Son güncelleme: {formatZaman(bolum.guncellemeTarihi)}{bolum.guncelleyenAd && ` · ${bolum.guncelleyenAd}`}</span>
        </div>
        <div className={tableStyles.actionBtns}>
          <button type="button" className={tableStyles.editBtn} title="Yukarı taşı" aria-label={`${bolum.baslik} bölümünü yukarı taşı`} disabled={ilk || siralaniyor} onClick={() => onMove?.(-1)}><ArrowUp size={15} /></button>
          <button type="button" className={tableStyles.editBtn} title="Aşağı taşı" aria-label={`${bolum.baslik} bölümünü aşağı taşı`} disabled={son || siralaniyor} onClick={() => onMove?.(1)}><ArrowDown size={15} /></button>
          <button type="button" className={tableStyles.editBtn} title="Geçmiş" aria-label={`${bolum.baslik} bölümünün geçmişi`} onClick={onHistory}><History size={15} /></button>
          <button type="button" className={tableStyles.editBtn} title="Düzenle" aria-label={`${bolum.baslik} bölümünü düzenle`} onClick={startEditing}><PenLine size={15} /></button>
          <button type="button" className={tableStyles.deleteBtn} title="Sil" aria-label={`${bolum.baslik} bölümünü sil`} onClick={onDelete}><Trash2 size={15} /></button>
        </div>
      </header>
      {bolum.icerik ? <ProjeIcerik html={bolum.icerik} /> : <p className={styles.sectionEmpty}>Bu bölüme henüz içerik yazılmadı.</p>}
    </section>
  );
}
