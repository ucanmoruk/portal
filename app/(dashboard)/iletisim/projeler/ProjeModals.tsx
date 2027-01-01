"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import tableStyles from "@/app/styles/table.module.css";
import { bugun, PROJE_DURUMLARI, type Proje } from "@/lib/projeTypes";
import { errorMessage, projeApi } from "./projeApi";

export function Modal({ title, width, busy, onClose, children }: { title: string; width?: "sm" | "lg"; busy: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  return (
    <div className={tableStyles.modalOverlay} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`${tableStyles.modal} ${width === "sm" ? tableStyles.modalSm : ""}`} style={width === "lg" ? { maxWidth: 860 } : undefined}>
        <div className={tableStyles.modalHeader}>
          <h2>{title}</h2>
          <button type="button" className={tableStyles.modalClose} disabled={busy} onClick={onClose} aria-label="Kapat"><X size={15} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Yeni proje ekleme ve mevcut proje bilgilerini düzenleme. */
export function ProjeFormModal({ proje, onClose, onSaved }: { proje: Proje | null; onClose: () => void; onSaved: (id: number) => void }) {
  const [form, setForm] = useState(() => ({ ad: proje?.ad ?? "", kategori: proje?.kategori ?? "", tarih: proje?.tarih ?? bugun(), durum: proje?.durum ?? "Yeni" }));
  const [kategoriler, setKategoriler] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Daha önce yazılan kategoriler öneri olarak gösterilir; yeni kategori serbestçe yazılabilir.
  useEffect(() => {
    const controller = new AbortController();
    projeApi<{ kategoriler: string[] }>("?limit=1", { signal: controller.signal })
      .then(data => setKategoriler(data.kategoriler))
      .catch(() => { /* Öneriler gelmezse alan yine elle doldurulabilir. */ });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (proje) {
        await projeApi(`/${proje.id}`, { method: "PUT", json: form });
        onSaved(proje.id);
      } else {
        onSaved((await projeApi<{ id: number }>("", { method: "POST", json: form })).id);
      }
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Modal title={proje ? "Projeyi düzenle" : "Yeni proje"} busy={busy} onClose={onClose}>
      <form onSubmit={submit}>
        <div className={tableStyles.modalBody}>
          {error && <div className={tableStyles.formError} role="alert">{error}</div>}
          <div className={tableStyles.formGrid}>
            <div className={`${tableStyles.formGroup} ${tableStyles.colSpan2}`}>
              <label htmlFor="proje-ad">Proje adı <span className={tableStyles.required}>*</span></label>
              <input id="proje-ad" autoFocus required maxLength={260} value={form.ad} onChange={e => setForm(f => ({ ...f, ad: e.target.value }))} />
            </div>
            <div className={`${tableStyles.formGroup} ${tableStyles.colSpan2}`}>
              <label htmlFor="proje-kategori">Kategori</label>
              <input id="proje-kategori" list="proje-kategoriler" autoComplete="off" maxLength={120} placeholder="Yazın veya önerilerden seçin" value={form.kategori} onChange={e => setForm(f => ({ ...f, kategori: e.target.value }))} />
              <datalist id="proje-kategoriler">{kategoriler.map(kategori => <option key={kategori} value={kategori} />)}</datalist>
            </div>
            <div className={tableStyles.formGroup}>
              <label htmlFor="proje-tarih">Tarih <span className={tableStyles.required}>*</span></label>
              <input id="proje-tarih" type="date" required value={form.tarih} onChange={e => setForm(f => ({ ...f, tarih: e.target.value }))} />
            </div>
            <div className={tableStyles.formGroup}>
              <label htmlFor="proje-durum">Durum</label>
              <select id="proje-durum" value={form.durum} onChange={e => setForm(f => ({ ...f, durum: e.target.value as Proje["durum"] }))}>
                {PROJE_DURUMLARI.map(durum => <option key={durum}>{durum}</option>)}
              </select>
            </div>
          </div>
        </div>
        <div className={tableStyles.modalFooter}>
          <button type="button" className={tableStyles.cancelBtn} disabled={busy} onClick={onClose}>Vazgeç</button>
          <button type="submit" className={tableStyles.saveBtn} disabled={busy}>{busy ? "Kaydediliyor..." : proje ? "Kaydet" : "Oluştur ve aç"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function SilModal({ title, children, onClose, onConfirm }: { title: string; children: ReactNode; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Modal title={title} width="sm" busy={busy} onClose={onClose}>
      <div className={tableStyles.modalBody}>
        {error && <div className={tableStyles.formError} role="alert">{error}</div>}
        <p className={tableStyles.deleteWarning}>{children}</p>
      </div>
      <div className={tableStyles.modalFooter}>
        <button type="button" autoFocus className={tableStyles.cancelBtn} disabled={busy} onClick={onClose}>Vazgeç</button>
        <button type="button" className={tableStyles.deleteBtnPrimary} disabled={busy} onClick={() => void confirm()}>{busy ? "Siliniyor..." : "Sil"}</button>
      </div>
    </Modal>
  );
}
