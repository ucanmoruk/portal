"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { X, Plus, Pencil, Building2, Phone, Globe, MapPin, Users, Mail, Tags, MessageSquare, FileText, Clock } from "lucide-react";
import { crmCompanyContacts } from "@/lib/crmRules";
import type { CrmNote } from "@/lib/crmSales";
import { type SalesData, salesApi, salesDate } from "./salesApi";
import SalesCompanyForm from "./SalesCompanyForm";
import SalesMail from "./SalesMail";
import SalesMailLog from "./SalesMailLog";
import CrmMailComposer from "./CrmMailComposer";
import s from "./sales.module.css";

type Incoming = { id: number; email: string; subject: string; date: string; summary: string };
export default function SalesCompanyDialog({ companyId, initialTab = "Firma bilgileri", onClose, onChanged, onCreated }: { companyId: string; initialTab?: string; onClose: () => void; onChanged: () => Promise<void>; onCreated: (id: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<SalesData | null>(null), [tab, setTab] = useState(initialTab), [editing, setEditing] = useState(false);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState(""), [noteType, setNoteType] = useState<"Not" | "Telefon" | "Ziyaret">("Not");
  const noteId = useRef(crypto.randomUUID()), mutation = useRef(false);
  const [incoming, setIncoming] = useState<Incoming[] | null>(null), [incomingId, setIncomingId] = useState(""), [advanced, setAdvanced] = useState(false);
  const company = data?.companies.find(c => c.id === companyId);
  const load = useCallback(async (signal?: AbortSignal) => {
    if (companyId === "new") return;
    const result = await salesApi<SalesData>(`/api/crm/sales?companyId=${encodeURIComponent(companyId)}`, undefined, signal);
    if (!signal?.aborted) setData(result);
  }, [companyId]);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal).catch(e => { if (!controller.signal.aborted) setError(e.message); }); return () => controller.abort(); }, [load]);
  const refresh = useCallback(async () => { await Promise.all([load(), onChanged()]); }, [load, onChanged]);
  async function addNote(event: React.FormEvent) {
    event.preventDefault(); if (mutation.current || !note.trim()) return; mutation.current = true; setBusy(true); setError("");
    try { await salesApi("/api/crm/sales", { action: "note", id: noteId.current, companyId, text: note, type: noteType }); noteId.current = crypto.randomUUID(); setNote(""); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Not kaydedilemedi."); } finally { mutation.current = false; setBusy(false); }
  }
  async function showIncoming() {
    setBusy(true); setError("");
    try { const result = await salesApi<{ incoming: Incoming[] }>("/api/crm/sales?incoming=1"); const addresses = new Set(company ? crmCompanyContacts(company.data).map(c => c.email.toLowerCase()) : []); setIncoming(result.incoming.sort((a, b) => Number(addresses.has(b.email.toLowerCase())) - Number(addresses.has(a.email.toLowerCase())))); }
    catch (e) { setError(e instanceof Error ? e.message : "Gelen mailler okunamadı."); } finally { setBusy(false); }
  }
  async function matchReply() {
    if (mutation.current || !incomingId) return; mutation.current = true; setBusy(true); setError("");
    try { await salesApi("/api/crm/sales", { action: "matchReply", companyId, sourceId: Number(incomingId) }); setIncoming(current => current?.filter(r => r.id !== Number(incomingId)) || []); setIncomingId(""); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Eşleştirilemedi."); } finally { mutation.current = false; setBusy(false); }
  }
  async function saved(id: string) { await onChanged(); if (companyId === "new") onCreated(id); else { setEditing(false); await load(); } }
  const contacts = company ? [{ email: company.data.email, name: company.data.contact, role: company.data.emailRole || "" }, ...(company.data.contacts || [])].filter(c => c.email || c.name || c.role) : [];
  const tabs = ["Firma bilgileri", "Görüşme notları", "Mail hazırla", "Mail geçmişi", "Gelen yanıtlar"];
  return <dialog ref={dialog} className={s.dialog} aria-labelledby="sales-company-title" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <header className={s.dialogHeader}><div><div className={s.eyebrow}>{companyId === "new" ? "Yeni firma" : "Firma çalışma alanı"}</div><h2 id="sales-company-title">{company?.data.name || (companyId === "new" ? "Firma ekle" : "Firma yükleniyor…")}</h2>{company && <span className={s.muted}>{company.data.source}{company.data.customerId ? " · müşteri listesiyle bağlantılı" : ""}</span>}</div><button className={`${s.button} ${s.close}`} aria-label="Firma detayını kapat" onClick={onClose} disabled={busy}><X size={18} /></button></header>
    <div className={s.dialogBody}>
      {error && <div className={s.error} role="alert">{error}</div>}
      {companyId === "new" ? <SalesCompanyForm onSaved={saved} onCancel={onClose} /> : !data || !company ? <p className={s.muted}>{data ? "Firma artık aktif değil. Listeyi yenileyin." : "Firma bilgileri ve geçmiş yükleniyor…"}</p> : <>
        <nav className={s.dialogTabs} aria-label="Firma detay bölümleri">{tabs.map(t => <button className={s.button} aria-pressed={tab === t} key={t} onClick={() => { setTab(t); setEditing(false); }} disabled={busy}>{t}{t === "Mail geçmişi" ? ` (${data.mails.length})` : ""}</button>)}</nav>
        {tab === "Firma bilgileri" && (editing ? <SalesCompanyForm key={company.version} record={company} onSaved={saved} onCancel={() => setEditing(false)} /> : <>
          <div className={s.composeHeading}><div className={s.composeTitle}><span className={s.composeIcon}><Building2 size={20} /></span><div><h3>Firma özeti</h3><p>İletişim bilgileri ve yetkililer bir arada.</p></div></div><button className={s.button} onClick={() => setEditing(true)}><Pencil size={14} />Düzenle</button></div>
          <div className={s.companyTags}><span className={`${s.badge} ${s.priority}`} data-priority={company.data.priority || "Orta"}>{company.data.priority || "Orta"} öncelik</span>{(company.data.categories || []).map(c => <span className={s.badge} key={c}>{c}</span>)}</div>
          <div className={s.companyGrid}>
            <article className={s.detailCard}><h3><Building2 size={16} />İletişim bilgileri</h3><dl className={s.contactDetails}>
              <div><dt><Phone size={14} />Telefon</dt><dd>{company.data.phone || <span className={s.muted}>Henüz eklenmedi</span>}</dd></div>
              <div><dt><Globe size={14} />Web sitesi</dt><dd>{company.data.website ? <a className={s.detailLink} href={company.data.website} target="_blank" rel="noopener noreferrer">{company.data.website}</a> : <span className={s.muted}>Henüz eklenmedi</span>}</dd></div>
              <div><dt><MapPin size={14} />Adres</dt><dd>{company.data.address || <span className={s.muted}>Henüz eklenmedi</span>}</dd></div>
            </dl></article>
            <article className={s.detailCard}><h3><Users size={16} />Yetkililer<span className={s.countBadge}>{contacts.length}</span></h3><div className={s.contactList}>{contacts.map((c, i) => <div className={s.contactPerson} key={i}><span className={s.personAvatar}>{c.name ? c.name.trim().slice(0, 1).toLocaleUpperCase("tr") : <Users size={15} />}</span><div><strong>{c.name || "İsim belirtilmedi"}</strong>{c.role && <span>{c.role}</span>}{c.email ? <a className={s.detailLink} href={`mailto:${c.email}`}>{c.email}</a> : <span>E-posta eklenmedi</span>}</div>{i === 0 && <span className={s.contactLabel}>Ana kişi</span>}</div>)}{!contacts.length && <div className={s.sectionEmpty}><Users size={22} /><strong>Henüz yetkili eklenmedi</strong><span>Firma bilgilerini düzenleyerek kişi ekleyebilirsiniz.</span></div>}</div></article>
          </div>
          <article className={s.detailCard}><h3><Tags size={16} />Anahtar kelimeler</h3><div className={s.companyTags}>{company.data.keywords?.length ? company.data.keywords.map(k => <span className={s.badge} key={k}>{k}</span>) : <span className={s.muted}>Firma için anahtar kelime ekleyebilirsiniz.</span>}</div></article>
          <div className={s.detailFooter}><span className={s.muted}>Bir sonraki adımla görüşmeyi ilerletin.</span><div className={s.actions}><button className={s.button} onClick={() => setTab("Görüşme notları")}><MessageSquare size={14} />Not ekle</button><button className={s.primary} onClick={() => setTab("Mail hazırla")}><Mail size={14} />Mail hazırla</button></div></div>
        </>)}
        {tab === "Görüşme notları" && <section className={s.notesWorkspace}>
          <div className={s.composeHeading}><div className={s.composeTitle}><span className={s.composeIcon}><MessageSquare size={20} /></span><div><h3>Görüşme notları</h3><p>Her teması kaydedin, sonraki görüşmeye hazır olun.</p></div></div><span className={s.countBadge}>{data.notes.length} not</span></div>
          <form onSubmit={addNote} className={s.noteForm}>
            <div className={s.noteFormHeader}><h3><Plus size={16} />Yeni not</h3><label>Not türü<select className={s.button} value={noteType} onChange={e => setNoteType(e.target.value as typeof noteType)} disabled={busy}><option>Not</option><option>Telefon</option><option>Ziyaret</option></select></label></div>
            <label className={s.noteInput}>Görüşme detayı<textarea maxLength={12000} placeholder="Neler konuşuldu? Sonraki adım ne olacak?" value={note} onChange={e => setNote(e.target.value)} disabled={busy} /></label>
            <div className={s.detailFooter}><span className={s.muted}>Bu notlar AI mail taslaklarına da yol gösterir.</span><button className={s.primary} disabled={busy || !note.trim()}><Plus size={14} />{busy ? "Kaydediliyor…" : "Notu kaydet"}</button></div>
          </form>
          <div className={s.noteHistory}><div className={s.historyHeading}><Clock size={15} /><h3>Görüşme geçmişi</h3></div>{data.notes.map(r => <article className={s.noteEntry} key={r.id}><span className={s.noteMarker}>{r.data.type === "Telefon" ? <Phone size={14} /> : r.data.type === "Ziyaret" ? <MapPin size={14} /> : <FileText size={14} />}</span><div className={s.noteEntryBody}><header><strong>{(r.data as CrmNote).type}</strong><time dateTime={r.updatedAt}>{salesDate(r.updatedAt)}</time></header><p>{r.data.text}</p><span className={s.noteAuthor}>{r.updatedBy}</span></div></article>)}{!data.notes.length && <div className={s.sectionEmpty}><MessageSquare size={25} /><strong>İlk görüşme burada başlar</strong><span>Arama, ziyaret veya firma hakkındaki ilk notunuzu yukarıdan ekleyin.</span></div>}</div>
        </section>}
        <div hidden={tab !== "Mail hazırla"}><SalesMail key={companyId} company={company} data={data} refresh={refresh} /></div>
        {tab === "Mail geçmişi" && <><SalesMailLog mails={data.mails} /><button className={s.button} onClick={() => setAdvanced(v => !v)}>Gelişmiş alıcı / belirsiz gönderim kontrolü</button>{advanced && <CrmMailComposer companies={[company]} templates={[]} initialCompanyId={companyId} onClose={() => { setAdvanced(false); void refresh(); }} />}</>}
        {tab === "Gelen yanıtlar" && <section className={s.composer}><p className={s.muted}>Unique Talep posta kutusuna alınan gerçek e-postaları firmayla eşleştirin. Aynı e-posta yalnızca bir firmayla eşleşir. Otomatik yanıt tahmini yapılmaz.</p>{data.canMatchReplies && <button className={s.button} disabled={busy} onClick={() => void showIncoming()}>Gelen e-postayla eşleştir</button>}{incoming && <div className={s.card}><label>Gelen e-posta<select className={s.button} value={incomingId} onChange={e => setIncomingId(e.target.value)}><option value="">E-posta seçin</option>{incoming.map(r => <option key={r.id} value={r.id}>{r.email} · {r.subject} · {salesDate(r.date)}</option>)}</select></label>{incomingId && <p>{incoming.find(r => r.id === Number(incomingId))?.summary}</p>}{!incoming.length && <p className={s.muted}>Eşleştirilecek mail yok. Unique Talep bölümünden posta kutusunu güncelleyebilirsiniz.</p>}<div><button className={s.primary} disabled={busy || !incomingId} onClick={() => void matchReply()}>Bu firmayla eşleştir</button></div></div>}{data.replies.map(r => <article className={s.card} key={r.id}><h3>{r.data.subject}</h3><span className={s.muted}>{r.data.from} · {salesDate(r.data.receivedAt)} · Eşleştiren: {r.data.matchedBy}</span><p>{r.data.text}</p></article>)}{!data.replies.length && <p className={s.muted}>Henüz eşleştirilmiş yanıt yok.</p>}</section>}
      </>}
    </div>
  </dialog>;
}
