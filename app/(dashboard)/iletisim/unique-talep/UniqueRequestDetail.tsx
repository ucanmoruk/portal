"use client";
import Link from "next/link";
import { ArrowLeft, Building2, Check, FileText, Mail, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { UNIQUE_STATUSES, UNIQUE_CATEGORIES, type UniqueRequest } from "@/lib/uniqueTalepRules";
import { hydrateCrmOffer, type CrmOffer, type CrmService, type CrmPackage } from "@/lib/crmOffer";
import { uniqueMailSignatureHtml } from "@/lib/uniqueMailSignature";
import table from "@/app/styles/table.module.css";
import styles from "../spektrotek-talep/requests.module.css";
import ui from "./unique-talep.module.css";

type Firm = { ID: number; Ad: string };
async function jsonApi(url: string, body?: unknown) {
  const response = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json(); if (!response.ok) throw new Error(result.error || "İşlem tamamlanamadı."); return result;
}
export default function UniqueRequestDetail({ id }: { id: string }) {
  const [item, setItem] = useState<UniqueRequest | null>(null), [offer, setOffer] = useState<CrmOffer | null>(null);
  const [services, setServices] = useState<CrmService[]>([]), [packages, setPackages] = useState<CrmPackage[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [companySearch, setCompanySearch] = useState(""), [firms, setFirms] = useState<Firm[]>([]), [selectedCompany, setSelectedCompany] = useState("");
  const [serviceSearch, setServiceSearch] = useState(""), [selectedService, setSelectedService] = useState(""), [selectedPackage, setSelectedPackage] = useState("");
  const [catalogMode, setCatalogMode] = useState<"service" | "package">("service");
  const load = useCallback(async () => {
    try {
      const result = await jsonApi(`/api/unique-talep/${id}`); setItem(result.item); setOffer(result.item.offer || { recipient: result.item.companyName || result.item.name, email: result.item.email, subject: result.item.subject,
        replySubject: `Re: ${result.item.subject}`, replyBody: "Sayın Yetkili,\n\nTalebiniz için teşekkür ederiz. Fiyat teklifimizi ekte bilgilerinize sunarız.\n\nİyi çalışmalar dilerim.", warnings: [], items: [] });
      setServices(result.services); setPackages(result.packages); setCompanySearch(result.item.companyName || result.item.name);
    } catch (e) { setError(e instanceof Error ? e.message : "Talep okunamadı."); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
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
  function addCatalog(serviceId?: number, packageId?: number) {
    if (!offer) return;
    const extra = hydrateCrmOffer({ recipient: offer.recipient, email: offer.email, subject: offer.subject, replySubject: "", replyBody: "", warnings: [], items: serviceId ? [{ serviceId, quantity: 1, products: [] }] : [], packages: packageId ? [{ packageId, quantity: 1, products: [] }] : [] }, services, packages, { allowUnpriced: true });
    const groupSuffix = Date.now();
    setOffer({ ...offer, items: [...offer.items, ...extra.items.map(line => ({ ...line, packageGroup: line.packageGroup ? `${line.packageGroup}-${groupSuffix}` : null }))], warnings: [...offer.warnings, ...extra.warnings] });
  }
  if (!item || !offer) return <div className={table.page}><h1 className={table.pageTitle}>Unique Talep</h1>{error ? <p role="alert">{error}</p> : <p>Talep yükleniyor…</p>}<Link href="/iletisim/unique-talep">Talep listesine dön</Link></div>;
  const locked = busy || !!item.sentAt || ["Hazırlanıyor", "Gönderiliyor", "Belirsiz"].includes(item.mailState);
  const totals = offer.items.reduce<Record<string, number>>((acc, line) => { acc[line.currency] = (acc[line.currency] || 0) + line.quantity * line.price; return acc; }, {});
  const filteredServices = services.filter(service => service.Ad.toLocaleLowerCase("tr").includes(serviceSearch.toLocaleLowerCase("tr")));
  const money = (value: number, currency: string) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  return <div className={`${table.page} ${styles.page} ${ui.detailPage}`}>
    <div className={ui.detailHeader}>
      <div><Link className={ui.backLink} href="/iletisim/unique-talep"><ArrowLeft size={14} /> Unique talepler</Link><h1>Teklif hazırlama <span>#{item.id}</span></h1><p>{item.companyName || item.name} <span>·</span> {item.subject}</p></div>
      <div className={styles.actions}><span className={ui.stateBadge}>{item.status}</span><button className={styles.button} disabled={busy} onClick={() => void load()}>Kaydı yenile</button>{item.quoteId && <Link className={styles.button} target="_blank" href={`/teklif-print/${item.quoteId}`}>PDF önizle</Link>}</div>
    </div>
    {error && <p className={styles.error} role="alert">{error}</p>}{notice && <p className={styles.notice} role="status">{notice}</p>}
    {item.error && <p className={styles.error} role="alert">{item.error}</p>}
    <nav className={ui.steps} aria-label="Teklif hazırlama adımları">
      <a href="#teklif-firma"><span data-complete={!!item.companyId}>{item.companyId ? <Check size={14} /> : "1"}</span> Firma bilgileri</a>
      <a href="#teklif-hizmetler"><span data-complete={offer.items.length > 0}>{offer.items.length ? <Check size={14} /> : "2"}</span> Hizmetler ve fiyatlar</a>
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
          <div className={ui.sectionHead}><div className={ui.headingGroup}><FileText size={18} /><div><h2 id="hizmet-heading">Hizmetler ve fiyatlar</h2><p>Analizleri ekleyin, adet ve birim fiyatları düzenleyin.</p></div></div><button className={`${styles.button} ${ui.aiButton}`} disabled={locked || !!item.quoteId} onClick={() => void act("analyze")}><Sparkles size={15} />{busy ? "İşleniyor…" : "Yapay zekâ ile hazırla"}</button></div>
          {offer.warnings.length > 0 && <details className={ui.reviewNotes} open><summary>Kontrol edilecek notlar ({offer.warnings.length})</summary><ul>{offer.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>}
          <fieldset className={`${styles.fields} ${ui.subjectField}`} disabled={locked}><label className={styles.wide}>Teklif konusu<input maxLength={500} value={offer.subject} onChange={e => setOffer({ ...offer, subject: e.target.value })} /></label></fieldset>
          <div className={ui.catalog}>
            <div className={ui.catalogTabs} role="group" aria-label="Ekleme türü"><button type="button" aria-pressed={catalogMode === "service"} onClick={() => setCatalogMode("service")}>Hizmet ekle</button><button type="button" aria-pressed={catalogMode === "package"} onClick={() => setCatalogMode("package")}>Paket ekle</button></div>
            <fieldset className={ui.catalogFields} disabled={locked}>
              {catalogMode === "service" ? <>
                <label className={ui.searchField}><span>Hizmet ara</span><div><Search size={15} /><input placeholder="Analiz veya hizmet adı yazın…" value={serviceSearch} onChange={e => { setServiceSearch(e.target.value); setSelectedService(""); }} /></div></label>
                <label>Hizmet seçin<select value={selectedService} onChange={e => setSelectedService(e.target.value)}><option value="">{filteredServices.length ? "Listeden bir hizmet seçin" : "Eşleşen hizmet bulunamadı"}</option>{filteredServices.slice(0, 150).map(s => <option key={s.ID} value={s.ID}>{s.Ad} · {s.Fiyat ?? "0 (fiyat girilmemiş)"} {s.ParaBirimi}</option>)}</select></label>
                <button className={styles.primary} disabled={!selectedService} onClick={() => { addCatalog(Number(selectedService)); setSelectedService(""); }}><Plus size={15} /> Ekle</button>
              </> : <><label className={ui.packageField}>Analiz paketi<select value={selectedPackage} onChange={e => setSelectedPackage(e.target.value)}><option value="">Paket seçin</option>{packages.map(p => <option key={p.ID} value={p.ID}>{p.Ad}</option>)}</select></label><button className={styles.primary} disabled={!selectedPackage} onClick={() => { addCatalog(undefined, Number(selectedPackage)); setSelectedPackage(""); }}><Plus size={15} /> Paketi ekle</button></>}
            </fieldset>
            <p className={ui.catalogHint}>{catalogMode === "service" ? "Hizmet adını, adedi ve fiyatı ekledikten sonra düzenleyebilirsiniz. Liste fiyatı olmayan hizmetler 0 ile eklenir." : "Paket içindeki hizmetler, paket başlığıyla birlikte teklife eklenir."}</p>
          </div>
          <div className={ui.lineHeader}><h3>Teklif kalemleri <span>{offer.items.length}</span></h3><span>Fiyatlar KDV hariçtir</span></div>
          {offer.items.length ? <div className={ui.offerLines}><table className={ui.offerTable}><thead><tr><th>Hizmet / kapsam</th><th>Adet</th><th>Birim fiyat</th><th>Tutar</th><th><span className={ui.srOnly}>İşlem</span></th></tr></thead><tbody>{offer.items.map((line, index) => <tr key={index}>
            <td><input className={ui.serviceNameInput} aria-label={`${line.name || "Hizmet"} hizmet adı`} maxLength={500} value={line.name} disabled={locked} onChange={e => setOffer({ ...offer, items: offer.items.map((l, i) => i === index ? { ...l, name: e.target.value } : l) })} />{line.packageTitle && <small className={ui.packageBadge}>{line.packageTitle}</small>}<input className={ui.scopeInput} aria-label={`${line.name} kapsam`} placeholder="Ürün / kapsam ekleyin (isteğe bağlı)" value={line.products?.join("; ") || ""} disabled={locked} onChange={e => setOffer({ ...offer, items: offer.items.map((l, i) => i === index ? { ...l, products: e.target.value.split(";").map(v => v.trim()).filter(Boolean) } : l) })} /></td>
            <td><input aria-label={`${line.name} adet`} disabled={locked} type="number" min={1} step={1} value={line.quantity} onChange={e => setOffer({ ...offer, items: offer.items.map((l, i) => i === index ? { ...l, quantity: Number(e.target.value) } : l) })} /></td>
            <td><div className={ui.priceField}><input aria-label={`${line.name} fiyat`} disabled={locked} type="number" min={0} step="0.01" value={line.price} onChange={e => setOffer({ ...offer, items: offer.items.map((l, i) => i === index ? { ...l, price: Number(e.target.value) } : l) })} /><span>{line.currency}</span></div></td>
            <td className={ui.lineAmount}>{money(line.quantity * line.price, line.currency)}</td><td><button className={ui.removeButton} title="Kalemi kaldır" aria-label={`${line.name} kalemini kaldır`} disabled={locked} onClick={() => setOffer({ ...offer, items: offer.items.filter((_, i) => i !== index) })}><Trash2 size={15} /></button></td>
          </tr>)}</tbody></table></div> : <div className={ui.offerEmpty}><FileText size={28} /><strong>Teklifinize ilk hizmeti ekleyin</strong><p>Yukarıdan hizmet veya paket seçin, dilerseniz yapay zekâ ile bir taslak hazırlayın.</p></div>}
          {Object.entries(totals).length > 0 && <div className={ui.offerTotals}>{Object.entries(totals).map(([currency, total]) => <dl key={currency}><div><dt>Ara toplam</dt><dd>{money(total, currency)}</dd></div><div><dt>KDV (%20)</dt><dd>{money(total * .2, currency)}</dd></div><div className={ui.grandTotal}><dt>Genel toplam</dt><dd>{money(total * 1.2, currency)}</dd></div></dl>)}</div>}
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
    <div className={ui.actionBar}><div className={ui.actionStatus}><strong>{offer.items.length} teklif kalemi</strong><span>{item.sentAt ? "Teklif gönderildi" : !item.companyId ? "Göndermek için önce bir firma eşleştirin." : !offer.items.length ? "Devam etmek için hizmet ekleyin." : "Göndermeden önce kapsamı ve fiyatları kontrol edin."}</span></div><div className={styles.actions}><button className={styles.button} disabled={locked} onClick={() => void act("draft")}>Taslağı sakla</button><button className={styles.button} disabled={locked || !item.companyId || !offer.items.length} onClick={() => void act("quote")}>Teklif listesine kaydet</button><button className={styles.primary} disabled={locked || !item.companyId || !offer.items.length} onClick={() => void act("send")}><Mail size={15} /> Yanıt ve PDF teklifi gönder</button></div></div>
  </div>;
}
