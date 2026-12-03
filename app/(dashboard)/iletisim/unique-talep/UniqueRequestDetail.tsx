"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft, Building2, Check, FileText, Mail, Sparkles, X, Eye } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { UNIQUE_STATUSES, UNIQUE_CATEGORIES, type UniqueRequest } from "@/lib/uniqueTalepRules";
import type { CrmOffer } from "@/lib/crmOffer";
import { uniqueMailSignatureHtml } from "@/lib/uniqueMailSignature";
import table from "@/app/styles/table.module.css";
import styles from "../spektrotek-talep/requests.module.css";
import ui from "./unique-talep.module.css";

const StandardQuoteEditor = dynamic(() => import("@/app/(dashboard)/musteriler/teklif-listesi/TeklifTable"), { loading: () => <p role="status">Teklif ekranı yükleniyor…</p> });
type LinkedQuote = {
  header: { TeklifNo: number; DisTeklifKodu: string; KdvOran: number; GenelIskonto: number; Toplam: number; KisaAciklama: string };
  satirlar: { ID: number; HizmetAdi: string; Adet: number; Fiyat: number; Iskonto: number; ParaBirimi: string; PaketAdi?: string }[];
};
type Firm = { ID: number; Ad: string };
async function jsonApi(url: string, body?: unknown) {
  const response = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json(); if (!response.ok) throw new Error(result.error || "İşlem tamamlanamadı."); return result;
}
export default function UniqueRequestDetail({ id, userName = "" }: { id: string; userName?: string }) {
  const [item, setItem] = useState<UniqueRequest | null>(null), [offer, setOffer] = useState<CrmOffer | null>(null);
  const [linkedQuote, setLinkedQuote] = useState<LinkedQuote | null>(null);
  const previewDialog = useRef<HTMLDivElement>(null);
  const [editorOpen, setEditorOpen] = useState(false), [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [companySearch, setCompanySearch] = useState(""), [firms, setFirms] = useState<Firm[]>([]), [selectedCompany, setSelectedCompany] = useState("");
  const loadQuote = useCallback(async (quoteId: number | null) => {
    setLinkedQuote(null);
    if (quoteId) setLinkedQuote(await jsonApi(`/api/teklifler/${quoteId}`));
  }, []);
  const load = useCallback(async () => {
    try {
      const result = await jsonApi(`/api/unique-talep/${id}`); setItem(result.item); setOffer(result.item.offer || { recipient: result.item.companyName || result.item.name, email: result.item.email, subject: result.item.subject,
        replySubject: `Re: ${result.item.subject}`, replyBody: "Sayın Yetkili,\n\nTalebiniz için teşekkür ederiz. Fiyat teklifimizi ekte bilgilerinize sunarız.\n\nİyi çalışmalar dilerim.", warnings: [], items: [] });
      setCompanySearch(result.item.companyName || result.item.name);
      await loadQuote(result.item.quoteId);
    } catch (e) { setError(e instanceof Error ? e.message : "Talep okunamadı."); }
  }, [id, loadQuote]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!previewOpen) return;
    const previous = document.activeElement;
    previewDialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setPreviewOpen(false); };
    document.addEventListener("keydown", closeOnEscape);
    return () => { document.removeEventListener("keydown", closeOnEscape); if (previous instanceof HTMLElement) previous.focus(); };
  }, [previewOpen]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/teklifler/lookup?type=musteriler&q=${encodeURIComponent(companySearch)}`, { signal: controller.signal })
        .then(r => r.ok ? r.json() : Promise.reject(new Error("Firma listesi okunamadı.")))
        .then(result => setFirms(result.data || [])).catch(e => { if (e.name !== "AbortError") setError(e.message); });
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [companySearch]);
  async function act(action: string, extra: Record<string, unknown> = {}) {
    if (!item || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await jsonApi(`/api/unique-talep/${id}`, { action, version: item.version, ...(action === "draft" || action === "quote" || action === "send" ? { offer } : {}), ...extra });
      setItem(result.item); if (result.item.offer && action !== "edit") setOffer(result.item.offer);
      setNotice(action === "send" ? "Yanıt ve PDF teklif gönderildi. Talep durumu Teklif Gönderildi olarak güncellendi." : action === "analyze" ? "Teklif ve yanıt taslağı hazır. Kapsamı ve fiyatları kontrol edin." : action === "quote" ? "Teklif, teklif listesine kaydedildi." : "Değişiklikler kaydedildi.");
    } catch (e) { setError(e instanceof Error ? e.message : "İşlem tamamlanamadı. Sayfayı yenileyerek durumu kontrol edin."); }
    finally { setBusy(false); }
  }
  async function createFirm() {
    if (!item || busy || !companySearch.trim()) return;
    setBusy(true); setError("");
    try {
      const result = await jsonApi("/api/firmalar", { Ad: companySearch.trim(), Email: item.email, Yetkili: item.name });
      const saved = await jsonApi(`/api/unique-talep/${id}`, { action: "edit", version: item.version, companyId: Number(result.id) });
      setItem(saved.item); setSelectedCompany(String(result.id)); setNotice("Firma oluşturuldu ve talebe eşleştirildi.");
    } catch (e) { setError(e instanceof Error ? e.message : "Firma eklenemedi."); }
    finally { setBusy(false); }
  }
  async function saveStandardQuote(payload: Record<string, unknown>) {
    if (!item) return;
    setBusy(true); setError("");
    try {
      const result = await jsonApi(`/api/unique-talep/${id}`, { action: "quote-save", version: item.version, quote: payload, offer });
      setItem(result.item); setOffer(result.item.offer);
      await loadQuote(result.item.quoteId);
      setEditorOpen(false); setNotice("Teklif kaydedildi ve talebe eklendi. Önizleyebilir veya e-posta eki olarak gönderebilirsiniz.");
    } finally { setBusy(false); }
  }
  if (!item || !offer) return <div className={table.page}><h1 className={table.pageTitle}>Unique Talep</h1>{error ? <p role="alert">{error}</p> : <p>Talep yükleniyor…</p>}<Link href="/iletisim/unique-talep">Talep listesine dön</Link></div>;
  const locked = busy || !!item.sentAt || ["Hazırlanıyor", "Gönderiliyor", "Belirsiz"].includes(item.mailState);
  const quoteLines = linkedQuote?.satirlar || [];
  const quoteCurrency = quoteLines[0]?.ParaBirimi || "TRY";
  const subtotal = quoteLines.reduce((total, line) => total + Number(line.Adet) * Number(line.Fiyat) * (1 - Number(line.Iskonto || 0) / 100), 0);
  const discount = subtotal * Number(linkedQuote?.header.GenelIskonto || 0) / 100;
  const vat = (subtotal - discount) * Number(linkedQuote?.header.KdvOran ?? 20) / 100;
  const money = (value: number, currency: string) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  return <div className={`${table.page} ${styles.page} ${ui.detailPage}`}>
    <div className={ui.detailHeader}>
      <div><Link className={ui.backLink} href="/iletisim/unique-talep"><ArrowLeft size={14} /> Unique talepler</Link><h1>Teklif hazırlama <span>#{item.id}</span></h1><p>{item.companyName || item.name} <span>·</span> {item.subject}</p></div>
      <div className={styles.actions}><span className={ui.stateBadge}>{item.status}</span><button className={styles.button} disabled={busy} onClick={() => void load()}>Kaydı yenile</button>{item.quoteId && <button className={styles.button} onClick={() => setPreviewOpen(true)}>PDF önizle</button>}</div>
    </div>
    {error && <p className={styles.error} role="alert">{error}</p>}{notice && <p className={styles.notice} role="status">{notice}</p>}
    {item.error && <p className={styles.error} role="alert">{item.error}</p>}
    <nav className={ui.steps} aria-label="Teklif hazırlama adımları">
      <a href="#teklif-firma"><span data-complete={!!item.companyId}>{item.companyId ? <Check size={14} /> : "1"}</span> Firma bilgileri</a>
      <a href="#teklif-hizmetler"><span data-complete={!!item.quoteId}>{item.quoteId ? <Check size={14} /> : "2"}</span> Hizmetler ve fiyatlar</a>
      <a href="#teklif-yanit"><span>3</span> E-posta yanıtı</a>
    </nav>
    <div className={ui.workspace}>
      <div className={ui.stack}>
        <section id="teklif-firma" className={ui.section} aria-labelledby="firma-heading">
          <div className={ui.sectionHead}><div className={ui.headingGroup}><Building2 size={18} /><div><h2 id="firma-heading">Firma bilgileri</h2><p>Teklifin hazırlanacağı müşteri</p></div></div>{item.companyId && <span className={ui.linkedBadge}><Check size={13} /> Eşleştirildi</span>}</div>
          {item.companyId && <div className={ui.linkedCompany}><strong>{item.companyName}</strong><span>Firma #{item.companyId}</span></div>}
          <details className={ui.companyDetails} open={!item.companyId}><summary>{item.companyId ? "Firma eşleştirmesini düzenle" : "Mevcut firmayı seçin veya yeni firma oluşturun"}</summary>
            <fieldset className={styles.fields} disabled={locked || !!item.quoteId}>
              <label>Firma adı / ara<input value={companySearch} onChange={e => { setCompanySearch(e.target.value); setSelectedCompany(""); }} /></label>
              <label>Mevcut firma<select value={selectedCompany} onChange={e => setSelectedCompany(e.target.value)}><option value="">Firma seçin</option>{firms.map(f => <option key={f.ID} value={f.ID}>{f.Ad}</option>)}</select></label>
              <div className={`${styles.actions} ${styles.wide}`}><button className={styles.button} disabled={!selectedCompany} onClick={() => void act("edit", { companyId: Number(selectedCompany) })}>Seçili firmayla eşleştir</button><button className={styles.button} disabled={!companySearch.trim()} onClick={() => void createFirm()}>Yeni firma oluştur</button></div>
            </fieldset>
          </details>
        </section>
        <section id="teklif-hizmetler" className={ui.section} aria-labelledby="hizmet-heading">
          <div className={ui.sectionHead}><div className={ui.headingGroup}><FileText size={18} /><div><h2 id="hizmet-heading">Fiyat teklifi</h2><p>Hizmet, fiyat, iskonto ve KDV ayarlarını standart teklif ekranında düzenleyin.</p></div></div><button className={styles.primary} disabled={locked} onClick={() => setEditorOpen(true)}>{item.quoteId ? "Teklifi düzenle" : "Teklif oluştur"}</button></div>
          {!item.companyId && <p className={styles.muted}>Firmayı teklif popup’ında seçebilir veya yukarıdan eşleştirebilirsiniz.</p>}
          {!item.quoteId && <div className={ui.offerEmpty}><FileText size={28} /><strong>{offer.items.length ? "Teklif taslağı hazır" : "Henüz teklif oluşturulmadı"}</strong><p>{offer.items.length ? `${offer.items.length} kalem standart teklif ekranına aktarılacak. Fiyatları ve iskontoları kontrol edip kaydedin.` : "Standart teklif ekranında hizmetlerinizi seçin. Kaydettiğiniz teklif bu talebe otomatik eklenir."}</p><button className={`${styles.button} ${ui.aiButton}`} disabled={locked} onClick={() => void act("analyze")}><Sparkles size={15} />{busy ? "İşleniyor…" : "Yapay zekâ ile taslak hazırla"}</button></div>}
          {offer.warnings.length > 0 && !item.quoteId && <details className={ui.reviewNotes}><summary>Taslak notları ({offer.warnings.length})</summary><ul>{offer.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>}
          {item.quoteId && <>
            <div className={ui.attachmentCard}><div className={ui.headingGroup}><FileText size={22} /><div><strong>Fiyat teklifi #{linkedQuote?.header.DisTeklifKodu || linkedQuote?.header.TeklifNo || item.quoteId}</strong><p>{quoteLines.length} hizmet kalemi · E-postaya PDF olarak eklenecek</p></div></div><div className={styles.actions}><button className={styles.button} onClick={() => setPreviewOpen(true)}><Eye size={14} /> Önizle</button><a className={styles.button} href={`/api/teklif-print/${item.quoteId}/pdf?hideQuoteNumber=1&download=1`} target="_blank" rel="noreferrer">PDF indir</a></div></div>
            {linkedQuote && <><div className={ui.offerLines}><table className={ui.offerTable}><thead><tr><th>Hizmet</th><th>Adet</th><th>Birim fiyat</th><th>İskonto</th><th>Tutar</th></tr></thead><tbody>{quoteLines.map(line => <tr key={line.ID}><td><strong>{line.HizmetAdi}</strong>{line.PaketAdi && <small>{line.PaketAdi}</small>}</td><td>{line.Adet}</td><td>{money(Number(line.Fiyat), line.ParaBirimi)}</td><td>%{Number(line.Iskonto || 0)}</td><td className={ui.lineAmount}>{money(Number(line.Adet) * Number(line.Fiyat) * (1 - Number(line.Iskonto || 0) / 100), line.ParaBirimi)}</td></tr>)}</tbody></table></div><div className={ui.offerTotals}><dl><div><dt>Ara toplam</dt><dd>{money(subtotal, quoteCurrency)}</dd></div><div><dt>Genel iskonto (%{Number(linkedQuote.header.GenelIskonto || 0)})</dt><dd>−{money(discount, quoteCurrency)}</dd></div><div><dt>KDV (%{Number(linkedQuote.header.KdvOran ?? 20)})</dt><dd>{money(vat, quoteCurrency)}</dd></div><div className={ui.grandTotal}><dt>Genel toplam</dt><dd>{money(subtotal - discount + vat, quoteCurrency)}</dd></div></dl></div></>}
          </>}
        </section>
        <section id="teklif-yanit" className={ui.section} aria-labelledby="yanit-heading">
          <div className={ui.sectionHead}><div className={ui.headingGroup}><Mail size={18} /><div><h2 id="yanit-heading">E-posta yanıtı</h2><p>Teklif PDF olarak yanıta eklenecek.</p></div></div><span className={ui.sender}>info@uniqueanalyse.com</span></div>
          <fieldset className={styles.fields} disabled={locked}><label>Alıcı<input type="email" maxLength={320} value={offer.email} onChange={e => setOffer({ ...offer, email: e.target.value })} /></label><label>Konu<input maxLength={500} value={offer.replySubject || ""} onChange={e => setOffer({ ...offer, replySubject: e.target.value })} /></label><label className={styles.wide}>Yanıt metni<textarea rows={7} maxLength={16000} value={offer.replyBody || ""} onChange={e => setOffer({ ...offer, replyBody: e.target.value })} /></label></fieldset>
          <details className={ui.signatureDetails}><summary>E-postaya eklenecek imzayı gör</summary><div className={ui.signature} aria-label="Oğuzhan Eker e-posta imzası" dangerouslySetInnerHTML={{ __html: uniqueMailSignatureHtml() }} /></details>
          {item.sentAt && <p className={styles.notice}>Gönderildi: {new Date(item.sentAt).toLocaleString("tr-TR")}</p>}
        </section>
      </div>
      <aside className={ui.context} aria-label="Talep bilgileri">
        <section className={ui.section}><div className={ui.sectionHead}><div className={ui.headingGroup}><Mail size={17} /><h2>Gelen talep</h2></div><span className={ui.requestNumber}>#{item.id}</span></div><h3 className={ui.requestSubject}>{item.subject}</h3><p className={ui.requestSender}><strong>{item.name}</strong><span>{item.email}</span><time>{new Date(item.date).toLocaleString("tr-TR")}</time></p><details className={ui.originalMail} open><summary>E-posta içeriği</summary><pre className={ui.mailText}>{item.text}</pre></details>{item.reason && <p className={ui.catalogHint}>{item.reason}</p>}
          <details className={ui.requestSettings}><summary>Talep sınıfı ve durumu</summary><fieldset className={styles.fields} disabled={busy || ["Hazırlanıyor", "Gönderiliyor", "Belirsiz"].includes(item.mailState)}><label>Sınıf<select value={item.category} onChange={e => void act("edit", { category: e.target.value })}>{UNIQUE_CATEGORIES.map(s => <option key={s}>{s}</option>)}</select></label><label>Durum<select value={item.status} onChange={e => void act("edit", { status: e.target.value })}>{UNIQUE_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label><label className={styles.wide}><span><input type="checkbox" checked={item.potential} onChange={e => void act("edit", { potential: e.target.checked })} /> Potansiyel müşteri</span></label></fieldset></details>
        </section>
            <details className={`${ui.audit} ${ui.card}`}><summary>E-posta gönderim kaydı <span>{item.mailState}</span></summary><div className={ui.auditBody}>
      <p className={styles.muted}>Durum: <strong>{item.mailState}</strong> · Gönderen: info@uniqueanalyse.com</p>
      {item.mailLog?.length ? <div className={ui.stack}>{[...item.mailLog].reverse().map((entry, index) => <details key={`${entry.startedAt}-${index}`} open={index === 0}>
        <summary>{new Date(entry.startedAt).toLocaleString("tr-TR")} · {entry.state}</summary>
        <dl className={ui.mailLog}>
          <dt>Alıcı (To)</dt><dd>{entry.to}</dd><dt>Bilgi (CC)</dt><dd>{entry.cc || "Yok"}</dd>
          <dt>Konu</dt><dd>{entry.subject}</dd><dt>Ek</dt><dd>{entry.attachment}</dd>
          <dt>İşlemi başlatan kullanıcı</dt><dd>{entry.by}</dd>
          <dt>Tamamlanma zamanı</dt><dd>{entry.completedAt ? new Date(entry.completedAt).toLocaleString("tr-TR") : "Sonuç kaydı bekleniyor"}</dd>
          <dt>Sunucunun kabul ettiği adresler</dt><dd>{entry.accepted?.join(", ") || "Kayıt yok"}</dd>
          <dt>Sunucunun reddettiği adresler</dt><dd>{entry.rejected ? entry.rejected.join(", ") || "Yok" : "Kayıt yok"}</dd>
          <dt>Mesaj kimliği</dt><dd>{entry.messageId || "Kayıt yok"}</dd>
          <dt>SMTP yanıtı</dt><dd>{entry.response || "Kayıt yok"}</dd>
          {entry.errorCode && <><dt>Hata kodu</dt><dd>{entry.errorCode}</dd></>}
        </dl>
      </details>)}</div> : <p className={styles.muted}>{item.sentAt ? `Gönderim zamanı: ${new Date(item.sentAt).toLocaleString("tr-TR")}. Mesaj kimliği: ${item.sentMessageId || "Kayıt yok"}. Bu eski gönderim için To/CC ve SMTP yanıtı saklanmamış.` : "Henüz bir SMTP gönderim kaydı yok."}</p>}
      <p className={styles.muted}>SMTP kabulü, e-postanın alıcı tarafından okunduğu veya gelen kutusuna ulaştığı anlamına gelmez. Belirsiz sonuçlarda tekrar göndermeden önce posta sunucusu kayıtlarını kontrol edin.</p>
    </div></details>

      </aside>
    </div>
    <div className={ui.actionBar}><div className={ui.actionStatus}><strong>{item.quoteId ? `Teklif #${item.quoteId} eklendi` : "Teklif hazırlanıyor"}</strong><span>{item.sentAt ? "Teklif gönderildi" : !item.companyId ? "Teklif ekranında bir firma seçip kaydedin." : !item.quoteId ? "Teklifi oluşturup kaydedin, ardından e-posta yanıtını gönderin." : "Kaydedilen teklif PDF olarak e-postaya eklenecek."}</span></div><div className={styles.actions}><button className={styles.button} disabled={locked} onClick={() => void act("draft")}>Yanıt taslağını sakla</button>{item.quoteId && <button className={styles.button} onClick={() => setPreviewOpen(true)}><Eye size={14} /> Teklifi önizle</button>}<button className={styles.primary} disabled={locked || !item.companyId || !item.quoteId} onClick={() => void act("send")}><Mail size={15} /> Yanıt ve PDF teklifi gönder</button></div></div>
    {editorOpen && <StandardQuoteEditor userName={userName} editor={{ company: item.companyId ? { ID: item.companyId, Ad: item.companyName } : null, quoteId: item.quoteId, offer, onSave: saveStandardQuote, onClose: () => setEditorOpen(false) }} />}
    {previewOpen && item.quoteId && <div className={table.modalOverlay} onClick={() => setPreviewOpen(false)}><div ref={previewDialog} className={`${table.modal} ${ui.quotePreview}`} role="dialog" aria-modal="true" aria-label="Teklif önizleme" onClick={event => event.stopPropagation()}><div className={table.modalHeader}><h2>Teklif önizleme</h2><button className={table.modalClose} aria-label="Önizlemeyi kapat" onClick={() => setPreviewOpen(false)}><X size={18} /></button></div><iframe title="Gönderilecek teklif" src={`/teklif-print/${item.quoteId}?pdfMode=1&hideQuoteNumber=1`} /></div></div>}
  </div>;
}
