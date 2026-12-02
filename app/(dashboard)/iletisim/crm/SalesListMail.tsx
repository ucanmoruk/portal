"use client";
import { useEffect, useRef, useState } from "react";
import { crmCompanyContacts, type CrmCompany, type CrmRecord, type CrmTemplate } from "@/lib/crmRules";
import type { CrmOutreach } from "@/lib/crmSales";
import { emailHasContent, emailPreviewDocument } from "@/lib/crmEmail";
import CrmEmailEditor from "./CrmEmailEditor";
import { salesApi, type SalesData } from "./salesApi";
import s from "./sales.module.css";

type Item = { company: CrmRecord<CrmCompany>; to: string; id: string; batch?: CrmRecord<CrmOutreach>; result?: string; attempted?: boolean };
export default function SalesListMail({ companies, templates, onClose }: { companies: CrmRecord<CrmCompany>[]; templates: CrmRecord<CrmTemplate>[]; onClose: () => void }) {
  const [items, setItems] = useState<Item[]>(() => companies.map(company => ({ company, to: crmCompanyContacts(company.data)[0]?.email || "", id: crypto.randomUUID() })));
  const [subject, setSubject] = useState(""), [body, setBody] = useState(""), [format, setFormat] = useState<"text" | "html">("html");
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [reviewed, setReviewed] = useState(false), [preview, setPreview] = useState(0), [access, setAccess] = useState<SalesData | null>(null);
  const lock = useRef(false), stop = useRef(false), dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { stop.current = false; dialog.current?.showModal(); const controller = new AbortController(); void salesApi<SalesData>("/api/crm/sales", undefined, controller.signal).then(setAccess).catch(e => { if (!controller.signal.aborted) setError(e.message); }); return () => { controller.abort(); stop.current = true; }; }, []);
  const ready = items.length > 0 && items.every(item => item.to && item.company.data.permission !== "Ret") && !!subject.trim() && emailHasContent(body);
  async function prepare() {
    if (lock.current) return; lock.current = true; setError("");
    const next = items.map(item => ({ ...item }));
    try {
      for (let i = 0; i < next.length; i++) {
        setBusy(`${i + 1}/${next.length} firma hazırlanıyor…`);
        if (!next[i].batch) {
          const result = await salesApi<{ batch: CrmRecord<CrmOutreach> }>("/api/crm/sales", { action: "review", id: next[i].id, companyId: next[i].company.id, subject, body, format, to: next[i].to, cc: [] });
          next[i].batch = result.batch; setItems([...next]);
        }
      }
      setReviewed(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Hazırlık tamamlanamadı."); }
    finally { setBusy(""); lock.current = false; }
  }
  async function send() {
    if (lock.current) return; lock.current = true; stop.current = false; setError("");
    const next = items.map(item => ({ ...item }));
    try {
      for (let i = 0; i < next.length; i++) {
        if (stop.current) break;
        const item = next[i]; if (!item.batch || item.attempted) continue;
        item.attempted = true; setItems([...next]); setBusy(`${i + 1}/${next.length} · ${item.company.data.name} gönderiliyor…`);
        try {
          const result = await salesApi<{ batch: CrmRecord<CrmOutreach> }>("/api/crm/sales", { action: "send", id: item.batch.id, version: item.batch.version, confirmTo: item.batch.data.recipients.map(r => r.email), confirmFrom: item.batch.data.sender });
          item.batch = result.batch; item.result = result.batch.data.results.every(r => r.state === "Gönderildi") ? "Gönderildi" : "Kontrol gerekli";
          if (item.result !== "Gönderildi") { stop.current = true; setError("Gönderim durduruldu. Devam etmeden önce mail günlüğündeki sonucu kontrol edin."); }
        } catch (e) { item.result = "Kontrol gerekli"; stop.current = true; setError(e instanceof Error ? e.message : "Gönderim sonucu kontrol edilmeli."); }
        setItems([...next]);
      }
    } finally { setBusy(""); lock.current = false; }
  }
  const frozen = items.some(item => item.batch), attempted = items.some(item => item.attempted);
  return <dialog ref={dialog} className={s.dialog} aria-labelledby="list-mail-title" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}><header className={s.dialogHeader}><div><h2 id="list-mail-title">Listeye mail hazırla</h2><p className={s.muted}>{items.length} firma · Her firmaya ayrı mesaj ve ayrı gönderim kaydı</p></div><button className={s.button} disabled={!!busy} onClick={onClose}>Kapat</button></header><div className={s.dialogBody}>{error && <p className={s.error} role="alert">{error}</p>}<p className={s.muted}>Firmalar birbirinin adresini görmez. Her mail kişiselleştirilir ve imzanız eklenir. Oğuzhan Eker her mailde CC’de yer alır.</p>{!access && <p role="status">Gönderim yetkileri yükleniyor…</p>}<label>İçerik seç<select disabled={!!busy || frozen} onChange={e => { const t = templates.find(t => t.id === e.target.value); setSubject(t?.data.subject || ""); setBody(t?.data.body || ""); setFormat(t?.data.format || "html"); }}><option value="">Yeni mail yaz</option>{templates.map(t => <option key={t.id} value={t.id}>{t.data.name}</option>)}</select></label><label>Konu<input maxLength={300} value={subject} disabled={!!busy || frozen} onChange={e => setSubject(e.target.value)} /></label><CrmEmailEditor value={body} format={format} disabled={!!busy || frozen} onChange={(value, mode) => { setBody(value); setFormat(mode); }} /><p className={s.muted}>{"{{firma}} ve {{yetkili}} her firmanın kendi bilgileriyle doldurulur."}</p><div className={s.tableWrap}><table className={s.table}><thead><tr><th>Firma</th><th>Ana alıcı</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>{items.map((item, index) => <tr key={item.company.id}><td>{item.company.data.name}</td><td><select aria-label={`${item.company.data.name} alıcısı`} value={item.to} disabled={!!busy || frozen} onChange={e => setItems(old => old.map((value, i) => i === index ? { ...value, to: e.target.value } : value))}><option value="">Adres seçin</option>{crmCompanyContacts(item.company.data).map(c => <option key={c.email} value={c.email}>{c.email} {c.name}</option>)}</select></td><td>{item.company.data.permission === "Ret" ? "Ret kaydı · gönderilemez" : item.result || (item.batch ? "Hazır" : item.to ? "Kontrol bekliyor" : "E-posta eksik")}</td><td><button className={s.button} disabled={!!busy || frozen} onClick={() => setItems(old => old.filter(value => value.company.id !== item.company.id))}>Çıkar</button></td></tr>)}</tbody></table></div>{reviewed && <section className={s.review}><h3>Gönderilecek mesajı kontrol edin</h3><label>Firma önizlemesi<select value={preview} onChange={e => setPreview(Number(e.target.value))}>{items.map((item, i) => <option key={item.company.id} value={i}>{item.company.data.name}</option>)}</select></label><p>{items[preview]?.batch?.data.sender}</p><strong>{items[preview]?.batch?.data.previewSubject}</strong><iframe className={s.signaturePreview} title="Firmaya özel gönderim önizlemesi" sandbox="" srcDoc={emailPreviewDocument(items[preview]?.batch?.data.previewHtml || "")} /></section>}<div className={s.actions}>{frozen && !attempted && <button className={s.button} disabled={!!busy} onClick={() => { setReviewed(false); setItems(old => old.map(item => ({ company: item.company, to: item.to, id: crypto.randomUUID() }))); }}>İçeriği düzenle</button>}{!reviewed ? <button className={s.primary} disabled={!!busy || !ready || !access?.canSend || !access.sender} onClick={() => void prepare()}>Firmalara göre hazırla ve önizle</button> : <button className={s.primary} disabled={!!busy || items.every(item => item.attempted) || items.some(item => item.result === "Kontrol gerekli") || !access?.canSend} onClick={() => void send()}>{items.filter(item => !item.attempted).length} firmaya ayrı ayrı gönder</button>}{busy && <><span role="status" className={s.muted}>{busy}</span>{attempted && <button className={s.button} onClick={() => { stop.current = true; }}>Bu mailden sonra durdur</button>}</>}{attempted && !busy && <p role="status">{items.filter(item => item.result === "Gönderildi").length} gönderildi · {items.filter(item => !item.attempted).length} bekliyor. Sonuçlar mail günlüğünde kayıtlıdır.</p>}</div></div></dialog>;
}
