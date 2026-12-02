"use client";
import { useState } from "react";
import CrmEmailEditor from "./CrmEmailEditor";
import { emailHasContent, emailPreviewDocument } from "@/lib/crmEmail";
import { salesApi } from "./salesApi";
import s from "./sales.module.css";

export default function SalesSignature({ initialHtml, canEdit, onSaved }: { initialHtml: string; canEdit: boolean; onSaved: () => Promise<void> }) {
  const [html, setHtml] = useState(initialHtml), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  async function save() {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { await salesApi("/api/crm/signature", { html }); await onSaved(); setNotice("İmza kaydedildi. Yeni hazırlanan maillerde kullanılacak."); }
    catch (e) { setError(e instanceof Error ? e.message : "İmza kaydedilemedi."); }
    finally { setBusy(false); }
  }
  return <section className={s.composer} aria-label="Mail imzası"><header><h2>Mail imzası</h2><p className={s.muted}>CRM maillerine otomatik eklenen ortak imzayı düzenleyin. Hazırlanmış gönderimlerin içeriği korunur.</p></header>{error && <p role="alert" className={s.error}>{error}</p>}{notice && <p role="status" className={s.notice}>{notice}</p>}<div className={s.signatureGrid}><div><h3>İmzayı düzenle</h3><CrmEmailEditor value={html} format="html" disabled={busy || !canEdit} onChange={setHtml} /><button className={s.primary} disabled={busy || !canEdit || !emailHasContent(html)} onClick={() => void save()}>{busy ? "Kaydediliyor…" : "İmzayı kaydet"}</button></div><div><h3>Görünüm</h3><iframe title="Mail imzası önizlemesi" className={s.signaturePreview} sandbox="" referrerPolicy="no-referrer" srcDoc={emailPreviewDocument(html)} /></div></div></section>;
}
