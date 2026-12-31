"use client";

import { useRef, useState } from "react";
import { workspaceFetch } from "@/lib/numuneWorkspaceClient";
import styles from "./RaporIslemleri.module.css";

type Mode = "reopen" | "revision";
type Props = {
  id: number;
  format: string;
  code: string;
  rev?: string | null;
  preview?: boolean;
  onDone: (mode: Mode, newRev: number) => void;
};

export default function RaporIslemleri({ id, format, code, rev, preview, onDone }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const revision = mode === "revision";
  const title = revision ? "Revizyon Yap" : "Düzeltmeye Aç";
  const current = parseInt(rev || "0", 10) || 0;
  const label = (n: number) => code + "-" + String(n).padStart(2, "0");

  function open(action: Mode) {
    setMode(action);
    setReason("");
    setError("");
    dialog.current?.showModal();
  }

  async function submit() {
    if (!mode || busy || (revision && !reason.trim())) return;
    setBusy(true);
    setError("");
    try {
      const res = await workspaceFetch(`/api/rapor-takip/${id}/revize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, mode, ...(revision ? { sebep: reason.trim() } : {}) }),
      });
      const result = await res.json();
      if (!res.ok || !result.ok) throw new Error(result.error || "Rapor işlemi tamamlanamadı.");
      dialog.current?.close();
      onDone(mode, result.yeniRev);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rapor işlemi tamamlanamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={preview ? styles.actions : styles.stack}>
      <button type="button" onClick={() => open("reopen")}>Düzeltmeye Aç</button>
      <button type="button" onClick={() => open("revision")}>Revizyon Yap</button>
      <dialog ref={dialog} className={styles.dialog} aria-label={title} onClose={() => setMode(null)}
        onCancel={event => { if (busy) event.preventDefault(); }}>
        <h3>{title}</h3>
        <p><strong>{code}</strong> · {format}</p>
        <p>Mevcut onay ve varsa yayın kaldırılır. Bağlı Türkçe ve İngilizce raporlar birlikte açılır.</p>
        {revision ? (
          <p>Rev.{current} → <strong>Rev.{current + 1}</strong>. Numune “Kabul Bekleyenler” listesine döner.</p>
        ) : (
          <p>Revizyon numarası, açıklaması ve laboratuvar kabulü korunur. Rapor yeniden onay bekler.</p>
        )}
        {preview && mode && (
          <iframe title="Son onaylı rapor" src={`/rapor-onay-print/${id}?format=${encodeURIComponent(format)}`} />
        )}
        {revision && (
          <label>
            Revizyon sebebi
            <textarea rows={2} required disabled={busy} value={reason} onChange={e => setReason(e.target.value)} />
            {reason.trim() && <small>{label(current)} numaralı rapor {reason.trim()} sebebi ile revize edilmiştir. {label(current)} numaralı rapor geçersizdir. Geçerli rapor numarası {label(current + 1)}.</small>}
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className={styles.controls}>
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Vazgeç</button>
          <button type="button" disabled={busy || (revision && !reason.trim())} onClick={submit}>
            {busy ? "İşleniyor…" : title}
          </button>
        </div>
      </dialog>
    </div>
  );
}
