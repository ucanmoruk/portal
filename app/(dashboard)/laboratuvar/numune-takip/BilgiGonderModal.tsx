"use client";
import { workspaceFetch } from "@/lib/numuneWorkspaceClient";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./kabulMail.module.css";

type Recipient = { email: string; source: "firma" | "danisman" | "manuel" };
type Gecmis = { GonderimTarihi: string; Alicilar: string; Durum: string; GonderenKullanici: string | null };
type Preview = { firmaAd: string; danismanAd: string; recipients: Recipient[]; numuneAdlari: string[]; gecmis: Gecmis[] };

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const SOURCE_LABEL: Record<Recipient["source"], string> = { firma: "Firma", danisman: "Danışman", manuel: "Eklenen" };
const SOURCE_COLOR: Record<Recipient["source"], string> = { firma: "#0071e3", danisman: "#7a3ff2", manuel: "#636366" };
const fmt = (v: string) => { const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/); return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : v; };

/** Evrak için numune kabul bilgi maili: alıcı listesi düzenlenir, gönderim NKR_KabulMailLog'a yazılır. */
export default function BilgiGonderModal({ evrakNo, onClose }: { evrakNo: string; onClose: () => void }) {
  const [data, setData] = useState<Preview | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string[] | null>(null);
  const sending = useRef(false);
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => previous?.focus();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    workspaceFetch(`/api/numune-kabul/bilgi-gonder?evrakNo=${encodeURIComponent(evrakNo)}`, { signal: controller.signal, cache: "no-store" })
      .then(async res => { const json = await res.json(); if (!res.ok) throw new Error(json.error || "Bilgiler alınamadı"); return json as Preview; })
      .then(json => { setData(json); setRecipients(json.recipients); })
      .catch(e => { if (e.name !== "AbortError") setError(e.message || "Bilgiler alınamadı"); });
    return () => controller.abort();
  }, [evrakNo]);

  const addDraft = () => {
    const parts = draft.split(/[\s,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return true;
    const bad = parts.filter(p => !EMAIL_RE.test(p));
    if (bad.length) { setFieldError(`Geçersiz adres: ${bad.join(", ")}`); return false; }
    setFieldError("");
    setRecipients(current => {
      const have = new Set(current.map(r => r.email));
      return [...current, ...[...new Set(parts)].filter(p => !have.has(p)).map(email => ({ email, source: "manuel" as const }))].slice(0, 20);
    });
    setDraft("");
    return true;
  };
  const send = async () => {
    if (sending.current) return;
    if (!addDraft()) return;
    sending.current = true; setBusy(true); setError("");
    try {
      // addDraft state güncellemesi bu render'da görünmeyebilir; taslağı da dahil et.
      const pending = draft.split(/[\s,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
      const list = [...new Set([...recipients.map(r => r.email), ...pending])];
      const res = await workspaceFetch("/api/numune-kabul/bilgi-gonder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ evrakNo, recipients: list }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gönderilemedi");
      setSent(json.alicilar || list);
    } catch (e) { setError(e instanceof Error ? e.message : "Gönderilemedi"); }
    finally { sending.current = false; setBusy(false); }
  };

  const input = { flex: 1, minWidth: 180, padding: "8px 10px", border: "1px solid var(--color-border)", borderRadius: 7, fontSize: "0.85rem", background: "var(--color-surface)", color: "var(--color-text-primary)", fontFamily: "inherit", boxSizing: "border-box" as const };
  return createPortal(<div className={styles.overlay} onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="bilgi-gonder-title" className={styles.dialog} style={{ maxWidth: 560 }}
      onKeyDown={e => { if (e.key === "Escape" && !busy) { e.preventDefault(); onClose(); } }}>
      <div className={styles.header}><h2 id="bilgi-gonder-title">Bilgi Gönder · Evrak {evrakNo}</h2><button className={styles.close} onClick={onClose} disabled={busy} aria-label="Kapat">×</button></div>
      {error && <p role="alert" style={{ color: "#b42318", margin: "0 0 10px" }}>{error}</p>}
      {sent ? <p role="status">Bilgi maili {sent.length} alıcıya gönderildi: {sent.join(", ")}</p> : data ? <>
        <p className={styles.notice}>{data.firmaAd || "Firma"}{data.danismanAd ? ` · Danışman: ${data.danismanAd}` : ""} · {data.numuneAdlari.length} numune</p>
        <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
          <label htmlFor="bilgi-alici" style={{ fontSize: "0.8rem", fontWeight: 600 }}>Alıcılar</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: 8, border: "1px solid var(--color-border)", borderRadius: 8, minHeight: 44 }}>
            {recipients.length === 0 && <span style={{ fontSize: "0.8rem", color: "var(--color-text-tertiary)", alignSelf: "center" }}>Kayıtlı e-posta bulunamadı; adres ekleyin.</span>}
            {recipients.map(r => (
              <span key={r.email} title={SOURCE_LABEL[r.source]} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 4px 3px 10px", borderRadius: 14, background: "var(--color-surface-2)", border: `1px solid ${SOURCE_COLOR[r.source]}55`, fontSize: "0.8rem" }}>
                <span style={{ width: 6, height: 6, borderRadius: 3, background: SOURCE_COLOR[r.source] }} aria-hidden />{r.email}
                <button type="button" aria-label={`${r.email} adresini çıkar`} disabled={busy} onClick={() => setRecipients(c => c.filter(x => x.email !== r.email))}
                  style={{ border: "none", background: "transparent", cursor: "pointer", fontSize: 14, lineHeight: 1, color: "var(--color-text-secondary)", padding: "0 4px" }}>×</button>
              </span>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input id="bilgi-alici" autoFocus style={input} value={draft} placeholder="E-posta ekle (Enter ile ekler; virgülle birden fazla)" disabled={busy}
              onChange={e => { setDraft(e.target.value); setFieldError(""); }}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addDraft(); } }}
              onBlur={() => { if (draft.trim()) addDraft(); }} />
            <button type="button" onClick={addDraft} disabled={busy || !draft.trim()} style={{ padding: "8px 12px", border: "1px solid var(--color-border)", borderRadius: 7, background: "var(--color-surface)", cursor: "pointer" }}>Ekle</button>
          </div>
          {fieldError && <span role="alert" style={{ fontSize: "0.75rem", color: "#b42318" }}>{fieldError}</span>}
          <span style={{ fontSize: "0.72rem", color: "var(--color-text-tertiary)" }}>Gönderen: info@uniqueanalyse.com · Mavi: firma, mor: danışman adresi.</span>
        </div>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: 4 }}>Mailde yer alacak numuneler</div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.8rem", maxHeight: 110, overflow: "auto" }}>{data.numuneAdlari.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </div>
        {data.gecmis.length > 0 && <details style={{ fontSize: "0.78rem", marginBottom: 8 }}><summary style={{ cursor: "pointer" }}>Önceki gönderimler ({data.gecmis.length})</summary>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{data.gecmis.map((g, i) => <li key={i}>{fmt(g.GonderimTarihi)} · {g.Durum} · {g.Alicilar}</li>)}</ul></details>}
      </> : !error && <p role="status">Alıcılar hazırlanıyor…</p>}
      <div className={styles.actions}><button onClick={onClose} disabled={busy}>{sent ? "Kapat" : "Vazgeç"}</button>
        {!sent && <button className={styles.send} disabled={!data || busy || (recipients.length === 0 && !draft.trim())} onClick={send}>{busy ? "Gönderiliyor…" : "Bilgi Gönder"}</button>}</div>
    </section>
  </div>, document.body);
}
