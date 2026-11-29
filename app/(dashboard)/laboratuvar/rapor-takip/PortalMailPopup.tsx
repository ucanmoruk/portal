"use client";
import { workspaceFetch } from "@/lib/numuneWorkspaceClient";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "../numune-takip/kabulMail.module.css";

type Recipient = { email: string; source: "firma" | "danisman" | "manuel" };
type Group = { firmaAd: string; danismanAd: string; nkrIds: number[]; numuneAdlari: string[]; recipients: Recipient[] };
type Result = { firmaAd: string; ok: boolean; error?: string; alicilar: string[] };

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const SOURCE_LABEL = { firma: "Firma", danisman: "Danışman", manuel: "Eklenen" } as const;
const SOURCE_COLOR = { firma: "#0071e3", danisman: "#7a3ff2", manuel: "#636366" } as const;

function RecipientEditor({ group, disabled, onChange }: { group: Group; disabled: boolean; onChange: (recipients: Recipient[]) => void }) {
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState("");
  const add = () => {
    const parts = draft.split(/[\s,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return;
    const bad = parts.filter(p => !EMAIL_RE.test(p));
    if (bad.length) { setErr(`Geçersiz adres: ${bad.join(", ")}`); return; }
    const have = new Set(group.recipients.map(r => r.email));
    onChange([...group.recipients, ...[...new Set(parts)].filter(p => !have.has(p)).map(email => ({ email, source: "manuel" as const }))].slice(0, 20));
    setDraft(""); setErr("");
  };
  const field = { flex: 1, minWidth: 180, padding: "8px 10px", border: "1px solid var(--color-border)", borderRadius: 7, fontSize: "0.85rem", background: "var(--color-surface)", color: "var(--color-text-primary)", fontFamily: "inherit", boxSizing: "border-box" as const };
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: 8, border: "1px solid var(--color-border)", borderRadius: 8, minHeight: 44 }}>
        {group.recipients.length === 0 && <span style={{ fontSize: "0.8rem", color: "var(--color-text-tertiary)", alignSelf: "center" }}>Kayıtlı e-posta bulunamadı; adres ekleyin.</span>}
        {group.recipients.map(r => (
          <span key={r.email} title={SOURCE_LABEL[r.source]} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 4px 3px 10px", borderRadius: 14, background: "var(--color-surface-2)", border: `1px solid ${SOURCE_COLOR[r.source]}55`, fontSize: "0.8rem" }}>
            <span style={{ width: 6, height: 6, borderRadius: 3, background: SOURCE_COLOR[r.source] }} aria-hidden />{r.email}
            <button type="button" aria-label={`${r.email} adresini çıkar`} disabled={disabled} onClick={() => onChange(group.recipients.filter(x => x.email !== r.email))}
              style={{ border: "none", background: "transparent", cursor: "pointer", fontSize: 14, lineHeight: 1, color: "var(--color-text-secondary)", padding: "0 4px" }}>×</button>
          </span>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <input style={field} value={draft} disabled={disabled} aria-label={`${group.firmaAd} için e-posta ekle`} placeholder="E-posta ekle (Enter ile ekler; virgülle birden fazla)"
          onChange={e => { setDraft(e.target.value); setErr(""); }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }} onBlur={add} />
        <button type="button" disabled={disabled || !draft.trim()} onClick={add} style={{ padding: "8px 12px", border: "1px solid var(--color-border)", borderRadius: 7, background: "var(--color-surface)", cursor: "pointer" }}>Ekle</button>
      </div>
      {err && <span role="alert" style={{ fontSize: "0.75rem", color: "#b42318" }}>{err}</span>}
    </div>
  );
}

/** Portala gönderim sonrası: "Müşteriye bilgi maili gönderilsin mi?" — Hayır kapatır, Evet alıcı alanını aşağı doğru açar. */
export default function PortalMailPopup({ nkrIds, onClose }: { nkrIds: number[]; onClose: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const sending = useRef(false);
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => { dialogRef.current?.focus(); }, []);
  useEffect(() => {
    if (!expanded || groups) return;
    const controller = new AbortController();
    workspaceFetch(`/api/rapor-takip/portal-bilgi?nkrIds=${nkrIds.join(",")}`, { signal: controller.signal, cache: "no-store" })
      .then(async res => { const json = await res.json(); if (!res.ok) throw new Error(json.error || "Alıcılar alınamadı"); return json.groups as Group[]; })
      .then(setGroups)
      .catch(e => { if (e.name !== "AbortError") setError(e.message || "Alıcılar alınamadı"); });
    return () => controller.abort();
  }, [expanded, groups, nkrIds]);

  const send = async () => {
    if (sending.current || !groups) return;
    sending.current = true; setBusy(true); setError("");
    try {
      const res = await workspaceFetch("/api/rapor-takip/portal-bilgi", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groups: groups.map(g => ({ nkrIds: g.nkrIds, recipients: g.recipients.map(r => r.email) })) }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok && !json.results) throw new Error(json.error || "Gönderilemedi");
      setResults(json.results as Result[]);
    } catch (e) { setError(e instanceof Error ? e.message : "Gönderilemedi"); }
    finally { sending.current = false; setBusy(false); }
  };
  const canSend = groups && groups.length > 0 && groups.every(g => g.recipients.length > 0);
  const allOk = results?.every(r => r.ok);

  return createPortal(<div className={styles.overlay} onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="portal-mail-title" className={styles.dialog} style={{ maxWidth: 560, transition: "all .25s ease" }}
      onKeyDown={e => { if (e.key === "Escape" && !busy) { e.preventDefault(); onClose(); } }}>
      <div className={styles.header}><h2 id="portal-mail-title">Müşteriye raporların portalda olduğuna dair bilgi maili gönderilsin mi?</h2><button className={styles.close} onClick={onClose} disabled={busy} aria-label="Kapat">×</button></div>
      <p className={styles.notice}>{nkrIds.length} numunenin raporu portala gönderildi.</p>
      {error && <p role="alert" style={{ color: "#b42318", margin: "10px 0 0" }}>{error}</p>}
      {!expanded && <div className={styles.actions}>
        <button onClick={onClose}>Hayır</button>
        <button className={styles.send} onClick={() => setExpanded(true)}>Evet</button>
      </div>}
      {expanded && !results && (groups ? <div style={{ marginTop: 14, display: "grid", gap: 16 }}>
        {groups.map((g, i) => (
          <div key={g.nkrIds.join("-")} style={{ display: "grid", gap: 8 }}>
            <div style={{ fontSize: "0.85rem", fontWeight: 700 }}>{g.firmaAd}{g.danismanAd ? <span style={{ fontWeight: 500, color: "var(--color-text-secondary)" }}> · Danışman: {g.danismanAd}</span> : null}</div>
            <RecipientEditor group={g} disabled={busy} onChange={recipients => setGroups(cur => cur && cur.map((x, j) => j === i ? { ...x, recipients } : x))} />
            <div style={{ fontSize: "0.78rem", color: "var(--color-text-secondary)" }}>Numuneler: {g.numuneAdlari.join(", ")}</div>
          </div>))}
        <span style={{ fontSize: "0.72rem", color: "var(--color-text-tertiary)" }}>Gönderen: info@uniqueanalyse.com · Mavi: firma, mor: danışman adresi.</span>
        <div className={styles.actions} style={{ marginTop: 0 }}>
          <button onClick={onClose} disabled={busy}>Vazgeç</button>
          <button className={styles.send} disabled={!canSend || busy} onClick={send}>{busy ? "Gönderiliyor…" : "Mail Gönder"}</button>
        </div>
      </div> : !error && <p role="status" style={{ marginTop: 14 }}>Alıcılar hazırlanıyor…</p>)}
      {results && <div role="status" style={{ marginTop: 14, display: "grid", gap: 8 }}>
        {results.map((r, i) => <div key={i} style={{ fontSize: "0.85rem", color: r.ok ? "#248a3d" : "#b42318" }}>{r.ok ? "✓" : "✗"} {r.firmaAd}: {r.ok ? `${r.alicilar.join(", ")} adresine gönderildi.` : r.error}</div>)}
        <div className={styles.actions} style={{ marginTop: 6 }}>
          {!allOk && <button onClick={() => setResults(null)}>Tekrar dene</button>}
          <button className={styles.send} onClick={onClose}>Kapat</button>
        </div>
      </div>}
    </section>
  </div>, document.body);
}
