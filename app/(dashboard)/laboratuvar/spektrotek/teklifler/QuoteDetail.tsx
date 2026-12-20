'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Save, Printer, Copy, Plus, Trash2, Search } from 'lucide-react';
import {
  getQuote, getQuoteItems, saveQuote, createRevision,
} from '@/lib/spektrotek/quoteActions';
import { getQuoteCatalog } from '@/lib/spektrotek/catalogActions';
import { getExchangeRates } from '@/lib/spektrotek/exchangeRates';
import type { SktQuote, SktQuoteItem, SktProduct } from '@/lib/spektrotek/types';
import styles from '../spektrotek.module.css';
import ui from '../_components/dialogs.module.css';
import DialogFrame from '../_components/DialogFrame';
import { DEFAULT_QUOTE_NOTES } from '@/lib/spektrotek/quoteTerms';

interface ExtendedItem extends SktQuoteItem { note?: string }
type ItemValue = ExtendedItem[keyof ExtendedItem];

export default function QuoteDetail({ quoteId, embedded=false,onQuoteChange }: { quoteId:string;embedded?:boolean;onQuoteChange?:(id:string)=>void }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isPrint = !embedded && searchParams.get('print') === 'true';
  useEffect(()=>{if(isPrint)window.location.replace(`/spektrotek-teklif-yazdir/${quoteId}`);},[isPrint,quoteId]);
  const returnTo = searchParams.get('returnTo');
  const backHref = returnTo?.startsWith('/laboratuvar/spektrotek/teklif-detaylari')
    ? returnTo
    : '/laboratuvar/spektrotek/teklifler';

  const [quote, setQuote]   = useState<SktQuote | null>(null);
  const [items, setItems]   = useState<ExtendedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // product picker modal
  const [prodModalOpen, setProdModalOpen]   = useState(false);
  const [products, setProducts]             = useState<SktProduct[]>([]);
  const [prodSearch, setProdSearch]         = useState('');
  const [prodsLoading, setProdsLoading]     = useState(false);

  // exchange rates (for display)
  const [rates, setRates] = useState<{ USD: number; EUR: number; GBP: number } | null>(null);

  // discount
  const [discountAmt, setDiscountAmt] = useState(0);
  const [discountOpen, setDiscountOpen] = useState(false);

  const loadData = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    const [q, i] = await Promise.all([getQuote(quoteId), getQuoteItems(quoteId)]);
    setQuote(q ? {...q,notes:q.notes?.trim() ? q.notes : DEFAULT_QUOTE_NOTES} : null);
    const mapped: ExtendedItem[] = i.map(item => {
      const parts = (item.description || '').split('\nNot: ');
      return { ...item, description: parts[0], note: parts[1] || '' };
    });
    setItems(mapped);
    setDiscountAmt(Number(q?.discount || 0));
    getExchangeRates().then(setRates).catch(() => {});
    setLoading(false);
  }, [quoteId]);

  useEffect(() => { void (async () => { await loadData(); })(); }, [loadData]);

  async function openProductModal() {
    setProdModalOpen(true);
    if (products.length > 0) return;
    setProdsLoading(true);
    const data = await getQuoteCatalog();
    setProducts(data);
    setProdsLoading(false);
  }

  useEffect(()=>{if(!prodModalOpen)return;let active=true;const timer=setTimeout(()=>{void getQuoteCatalog(prodSearch).then(rows=>{if(active)setProducts(rows);}).catch(()=>{});},250);return()=>{active=false;clearTimeout(timer);};},[prodSearch,prodModalOpen]);

  function addProduct(p: SktProduct) {
    const itemBase: Omit<ExtendedItem, 'id'> = {
      quoteId,
      productId: 0,
      catalogId: Number(p.id),
      productCode: p.code,
      productName: p.name,
      description: p.name,
      brand: p.brand,
      quantity: 1,
      unit: p.unit,
      price: p.sellPrice,
      vatRate: p.vat ?? 20,
      amount: p.sellPrice,
      vatAmount: p.sellPrice * ((p.vat ?? 20) / 100),
      totalAmount: p.sellPrice * (1 + (p.vat ?? 20) / 100),
      note: '',
    };
    setItems(prev => [...prev, { ...itemBase, id: `tmp-${prev.length + 1}` }]);
    setProdModalOpen(false);
  }

  function changeItem(idx: number, field: keyof ExtendedItem, val: ItemValue) {
    const next = [...items];
    const it = { ...next[idx], [field]: val };
    if(field==='description'&&!it.productId&&!it.catalogId)it.productName=String(val);
    if (['quantity', 'price', 'vatRate'].includes(field as string)) {
      const qty   = field === 'quantity' ? Number(val) : it.quantity;
      const price = field === 'price'    ? Number(val) : it.price;
      const vat   = field === 'vatRate'  ? Number(val) : it.vatRate;
      it.amount      = qty * price;
      it.vatAmount   = it.amount * (vat / 100);
      it.totalAmount = it.amount + it.vatAmount;
    }
    next[idx] = it;
    setItems(next);
  }

  // totals
  const subTotal   = items.reduce((s, i) => s + (i.amount || 0), 0);
  const totalVat   = items.reduce((s, i) => s + (i.vatAmount || 0), 0);
  const grandTotal = items.reduce((s, i) => s + (i.totalAmount || 0), 0) - discountAmt;

  async function handleSave() {
    if (!quote || saving) return;
    setSaving(true);
    const toSave = items.map(it => ({
      ...it,
      description: it.description + (it.note?.trim() ? `\nNot: ${it.note}` : ''),
    }));
    const res = await saveQuote(quoteId, { ...quote, amount: grandTotal, discount: discountAmt }, toSave);
    setSaving(false);
    if (res.success) loadData(); else alert('Kaydetme hatası.');
  }

  async function handleRevision() {
    if (!quote || !confirm('Bu teklifin yeni bir revizyonunu oluşturmak istiyor musunuz?')) return;
    setSaving(true);
    const res = await createRevision(quoteId);
    setSaving(false);
    if (res.success && res.newQuoteId) { if(onQuoteChange)onQuoteChange(String(res.newQuoteId));else router.push(`/laboratuvar/spektrotek/teklifler/${res.newQuoteId}`); }
    else alert('Revizyon oluşturulamadı.');
  }

  const isEditable = quote?.status === 'Hazırlanıyor';
  const cur = quote?.currency || 'USD';
  const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2 });

  const filteredProducts = products.filter(p =>
    !prodSearch || p.name.toLowerCase().includes(prodSearch.toLowerCase()) || p.code?.toLowerCase().includes(prodSearch.toLowerCase())
  );

  if (loading) return <div style={{ padding: 32, textAlign: 'center', color: 'var(--color-text-tertiary)' }}>Yükleniyor…</div>;
  if (!quote)  return <div style={{ padding: 32, textAlign: 'center', color: 'var(--color-danger)' }}>Teklif bulunamadı.</div>;

  // ── Print view ────────────────────────────────────────────────────────────
  if (isPrint) {
    const quoteDate = quote.date ? new Date(quote.date) : new Date();
    const validUntil = new Date(quoteDate);
    validUntil.setDate(validUntil.getDate() + 30);
    const terms = quote.notes?.trim() || '1. Ödeme yöntemimiz siparişte peşindir.\n2. Fatura tutarı, fatura tarihindeki TCMB döviz satış kurundan hesaplanır.\n3. Teslim süresi stok durumuna göre ayrıca teyit edilir.';

    return (
      <div style={{ minHeight: '100vh', background: '#eef2f7', padding: '24px 0', boxSizing: 'border-box' }}>
        <style>{`
          @page { size: A4; margin: 12mm; }
          @media print {
            html, body { background: #fff !important; }
            .no-print { display: none !important; }
            .print-shell { width: auto !important; min-height: auto !important; margin: 0 !important; box-shadow: none !important; border: none !important; }
            .print-bg { background: #fff !important; padding: 0 !important; }
            thead { display: table-header-group; }
            tr, .avoid-break { break-inside: avoid; page-break-inside: avoid; }
          }
        `}</style>
        <div className="print-bg" style={{ width: '210mm', minHeight: '297mm', margin: '0 auto', background: 'white', color: '#172033', fontFamily: 'Arial, Helvetica, sans-serif', fontSize: 11, lineHeight: 1.45, boxShadow: '0 18px 60px rgba(15, 23, 42, 0.16)', boxSizing: 'border-box' }}>
          <div className="print-shell" style={{ minHeight: '297mm', padding: '18mm 16mm 14mm', boxSizing: 'border-box', borderTop: '8px solid #12324a' }}>
            <header style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 24, alignItems: 'start', marginBottom: 24 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <div style={{ width: 42, height: 42, borderRadius: 6, background: '#12324a', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 17, fontWeight: 800, letterSpacing: 0 }}>
                    ST
                  </div>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#12324a', letterSpacing: 0 }}>Spektrotek</div>
                    <div style={{ fontSize: 10, color: '#64748b' }}>Laboratuvar Cihazları ve Teknik Çözümler</div>
                  </div>
                </div>
                <div style={{ fontSize: 10, color: '#475569', lineHeight: 1.65 }}>
                  Spektrotek Lab. Cihazları Paz. Pr. ve Dan. A.Ş.<br />
                  Atatürk Mah. Hadımköy Yolu Cad. No 10/7, Esenyurt / İstanbul<br />
                  info@spektrotek.com
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 24, fontWeight: 800, color: '#12324a', marginBottom: 10 }}>Fiyat Teklifi</div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
                  <tbody>
                    {[
                      ['Teklif No', `#${quote.quoteNo}/${quote.rev ?? 0}`],
                      ['Tarih', quoteDate.toLocaleDateString('tr-TR')],
                      ['Geçerlilik', validUntil.toLocaleDateString('tr-TR')],
                      ['Sunan', quote.salesPersonName || '-'],
                    ].map(([label, value]) => (
                      <tr key={label}>
                        <td style={{ padding: '3px 0', color: '#64748b' }}>{label}</td>
                        <td style={{ padding: '3px 0', fontWeight: 700, color: '#172033' }}>{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </header>

            <section style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 22 }}>
              <div className="avoid-break" style={{ border: '1px solid #d8e0ea', borderRadius: 6, padding: 12, minHeight: 88 }}>
                <div style={{ color: '#64748b', fontSize: 9, textTransform: 'uppercase', fontWeight: 700, marginBottom: 6 }}>Müşteri</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#12324a', marginBottom: 4 }}>{quote.customerName || '-'}</div>
                <div style={{ color: '#475569', whiteSpace: 'pre-wrap' }}>{quote.customerAddress || '-'}</div>
                {quote.customerEmail && <div style={{ color: '#475569', marginTop: 4 }}>{quote.customerEmail}</div>}
              </div>

              <div className="avoid-break" style={{ border: '1px solid #d8e0ea', borderRadius: 6, padding: 12, minHeight: 88 }}>
                <div style={{ color: '#64748b', fontSize: 9, textTransform: 'uppercase', fontWeight: 700, marginBottom: 6 }}>Teklif Özeti</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px 12px' }}>
                  <span style={{ color: '#64748b' }}>Para Birimi</span><b>{cur}</b>
                  <span style={{ color: '#64748b' }}>Durum</span><b>{quote.status || '-'}</b>
                  <span style={{ color: '#64748b' }}>Talep No</span><b>{quote.requestDisplayNo ? `#${quote.requestDisplayNo}` : '-'}</b>
                  <span style={{ color: '#64748b' }}>Kalem Sayısı</span><b>{items.length}</b>
                </div>
              </div>
            </section>

            <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 18, fontSize: 10 }}>
              <thead>
                <tr style={{ background: '#12324a', color: 'white' }}>
                  {[
                    ['No', 'left'],
                    ['Kod', 'left'],
                    ['Açıklama', 'left'],
                    ['Miktar', 'center'],
                    ['B. Fiyat', 'right'],
                    ['KDV', 'right'],
                    ['Toplam', 'right'],
                  ].map(([label, align]) => (
                    <th key={label} style={{ padding: '8px 8px', textAlign: align as React.CSSProperties['textAlign'], fontWeight: 800, borderRight: '1px solid rgba(255,255,255,0.18)' }}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={it.id || i} className="avoid-break" style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '8px', color: '#64748b', verticalAlign: 'top' }}>{i + 1}</td>
                    <td style={{ padding: '8px', fontFamily: 'monospace', color: '#475569', verticalAlign: 'top' }}>{it.productCode || '-'}</td>
                    <td style={{ padding: '8px', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 700, color: '#172033' }}>{it.productName || it.description || '-'}</div>
                      {it.description && it.description !== it.productName && <div style={{ color: '#475569', marginTop: 2 }}>{it.description}</div>}
                      {it.note && <div style={{ color: '#b45309', fontSize: 9, marginTop: 4 }}>Not: {it.note}</div>}
                    </td>
                    <td style={{ padding: '8px', textAlign: 'center', verticalAlign: 'top', whiteSpace: 'nowrap' }}>{it.quantity} {it.unit}</td>
                    <td style={{ padding: '8px', textAlign: 'right', verticalAlign: 'top', whiteSpace: 'nowrap' }}>{fmt(it.price)} {cur}</td>
                    <td style={{ padding: '8px', textAlign: 'right', verticalAlign: 'top', whiteSpace: 'nowrap' }}>%{it.vatRate ?? 0}</td>
                    <td style={{ padding: '8px', textAlign: 'right', verticalAlign: 'top', fontWeight: 800, whiteSpace: 'nowrap' }}>{fmt(it.totalAmount || it.amount)} {cur}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <section className="avoid-break" style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 18, alignItems: 'start', marginBottom: 22 }}>
              <div style={{ border: '1px solid #d8e0ea', borderRadius: 6, padding: 12 }}>
                <div style={{ color: '#12324a', fontWeight: 800, marginBottom: 6 }}>Teklif Şartları</div>
                <div style={{ color: '#475569', whiteSpace: 'pre-wrap', fontSize: 10 }}>{terms}</div>
                {rates && cur !== 'TRY' && (
                  <div style={{ marginTop: 10, color: '#64748b', fontSize: 9 }}>
                    Bilgi amaçlı kur: USD {rates.USD.toFixed(4)} TL · EUR {rates.EUR.toFixed(4)} TL · GBP {rates.GBP.toFixed(4)} TL
                  </div>
                )}
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                <tbody>
                  <tr>
                    <td style={{ padding: '6px 8px', color: '#64748b', textAlign: 'right' }}>Ara Toplam</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>{fmt(subTotal)} {cur}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '6px 8px', color: '#64748b', textAlign: 'right' }}>KDV</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>{fmt(totalVat)} {cur}</td>
                  </tr>
                  {discountAmt > 0 && (
                    <tr>
                      <td style={{ padding: '6px 8px', color: '#b91c1c', textAlign: 'right' }}>İskonto</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', color: '#b91c1c', fontWeight: 700 }}>-{fmt(discountAmt)} {cur}</td>
                    </tr>
                  )}
                  <tr style={{ borderTop: '2px solid #12324a' }}>
                    <td style={{ padding: '10px 8px', fontWeight: 800, textAlign: 'right', color: '#12324a' }}>Genel Toplam</td>
                    <td style={{ padding: '10px 8px', fontWeight: 900, textAlign: 'right', fontSize: 15, color: '#12324a' }}>{fmt(grandTotal)} {cur}</td>
                  </tr>
                </tbody>
              </table>
            </section>

            <footer className="avoid-break" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, marginTop: 24, paddingTop: 18, borderTop: '1px solid #d8e0ea' }}>
              <div style={{ color: '#64748b', fontSize: 9 }}>
                Bu teklif, belirtilen geçerlilik tarihi sonuna kadar geçerlidir. Sipariş onayı sonrasında teslim ve ödeme koşulları nihai olarak teyit edilir.
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ height: 34 }} />
                <div style={{ display: 'inline-block', minWidth: 180, borderTop: '1px solid #94a3b8', paddingTop: 6, color: '#12324a', fontWeight: 800 }}>
                  {quote.salesPersonName || 'Yetkili'}
                </div>
              </div>
            </footer>

            <div className="no-print" style={{ position: 'fixed', bottom: 24, right: 24, display: 'flex', gap: 8 }}>
              <button onClick={() => window.close()} style={{ padding: '10px 16px', background: '#fff', color: '#172033', border: '1px solid #cbd5e1', borderRadius: 8, cursor: 'pointer', fontWeight: 700 }}>
                Kapat
              </button>
              <button onClick={() => window.print()} style={{ padding: '10px 20px', background: '#0f6fbf', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 800 }}>
                Yazdır / PDF
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Read-only quotes show values; draft quotes expose the same fields for editing.
  return <div className={ui.detailStack}>
    <div className={ui.detailTop}>
      <div className={ui.recordIdentity}>
        {!embedded && <button className={styles.btn} aria-label="Teklif listesine dön" onClick={() => router.push(backHref)}><ArrowLeft size={14}/></button>}
        <div><h1>Teklif #{quote.quoteNo}/{quote.rev ?? 0}</h1><p>{quote.customerName}</p></div>
      </div>
      <div className={ui.detailActions}>
        <span className={ui.statusBadge}>{quote.status}</span>
        <button className={styles.btn} onClick={() => window.open(`/spektrotek-teklif-yazdir/${quoteId}`, '_blank')}><Printer size={14}/> Önizle / yazdır</button>
        {isEditable
          ? <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={handleSave} disabled={saving}><Save size={14}/> {saving ? 'Kaydediliyor…' : 'Değişiklikleri kaydet'}</button>
          : <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={handleRevision} disabled={saving}><Copy size={14}/> {saving ? 'İşleniyor…' : 'Yeni revizyon oluştur'}</button>}
      </div>
    </div>

    <div className={ui.quoteInfo}>
      <section className={ui.section}>
        <div className={ui.sectionHeader}><h3>Teklif bilgileri</h3><span>{isEditable ? 'Taslak · düzenlenebilir' : 'Kayıtlı teklif'}</span></div>
        <dl className={ui.infoGrid}>
          <div><dt>Tarih</dt><dd>{new Date(quote.date).toLocaleDateString('tr-TR')}</dd></div>
          <div><dt>Para birimi</dt><dd>{isEditable ? <select aria-label="Teklif para birimi" className={styles.formSelect} value={quote.currency || 'USD'} onChange={e => setQuote({ ...quote, currency: e.target.value })}>{['USD','EUR','TRY','GBP'].map(c => <option key={c}>{c}</option>)}</select> : cur}</dd></div>
          <div><dt>Plasiyer</dt><dd>{quote.salesPersonName || '—'}</dd></div>
          <div><dt>İlgili talep</dt><dd>{quote.requestDisplayNo ? <a href={`/laboratuvar/spektrotek/talepler/${quote.requestDisplayNo}`} className={styles.textLink}>#{quote.requestDisplayNo}</a> : '—'}</dd></div>
        </dl>
        <div className={ui.sectionBody}>
          <label className={styles.formLabel} htmlFor="quote-detail-notes">Teklif koşulları ve notlar</label>
          {isEditable ? <textarea id="quote-detail-notes" className={styles.formTextarea} rows={4} value={quote.notes || ''} onChange={e => setQuote({ ...quote, notes: e.target.value })}/> : <p className={ui.noteText}>{quote.notes || 'Not eklenmemiş.'}</p>}
        </div>
      </section>
      <aside className={ui.composerAside}>
        <section className={ui.section}>
          <div className={ui.sectionHeader}><h3>Teklif özeti</h3></div>
          <div className={ui.sectionBody}>
            <div className={ui.summaryRows}>
              <div><span>Toplam</span><strong>{fmt(subTotal)} {cur}</strong></div>
              {discountAmt > 0 && <div><span>İskonto</span><strong>−{fmt(discountAmt)} {cur}</strong></div>}
              {discountAmt > 0 && <div><span>Ara toplam</span><strong>{fmt(subTotal - discountAmt)} {cur}</strong></div>}
              {isEditable && !discountOpen && <button type="button" className={styles.textLink} onClick={() => setDiscountOpen(true)}>{discountAmt > 0 ? 'İskontoyu düzenle' : '+ İskonto ekle'}</button>}
              {isEditable && discountOpen && <div><label htmlFor="quote-discount">İskonto tutarı</label><input id="quote-discount" className={styles.formInput} style={{width:110,textAlign:'right'}} type="number" min="0" step="0.01" value={discountAmt} onChange={e => setDiscountAmt(Number(e.target.value))}/></div>}
              <div><span>KDV</span><strong>{fmt(totalVat)} {cur}</strong></div>
              <div className={ui.grandTotal}><span>Genel toplam</span><strong>{fmt(grandTotal)} {cur}</strong></div>
            </div>
            <p className={ui.summaryNote}>{items.length} kalem · Tüm tutarlar {cur} cinsindendir.</p>
          </div>
        </section>
        <details className={ui.section}>
          <summary className={ui.sectionHeader}>TCMB döviz kurları</summary>
          <div className={`${ui.sectionBody} ${ui.rateList}`}>{rates ? (['USD','EUR','GBP'] as const).map(k => <div key={k}><span>{k}</span><strong>{rates[k].toFixed(4)} ₺</strong></div>) : <span>Kurlar yükleniyor…</span>}</div>
        </details>
      </aside>
    </div>

    <section className={ui.section}>
      <div className={ui.sectionHeader}><div><h3>Ürünler ve hizmetler</h3><p>{items.length} teklif kalemi</p></div>
        {isEditable && <div className={ui.detailActions}>
          <button className={styles.btn} onClick={openProductModal}><Search size={14}/> Katalogdan ekle</button>
          <button className={styles.btn} onClick={() => setItems(rows => [...rows, {id:crypto.randomUUID(),quoteId,productId:0,productName:'',description:'',productCode:'',quantity:1,unit:'Adet',price:0,vatRate:20,amount:0,vatAmount:0,totalAmount:0}])}><Plus size={14}/> Manuel kalem</button>
        </div>}
      </div>
      <div className={styles.overflowX}><table className={styles.table}>
        <colgroup>{[13,32,10,9,13,8,isEditable ? 11 : 15,...(isEditable ? [4] : [])].map((width,index) => <col key={index} style={{width:`${width}%`}}/>)}</colgroup>
        <thead><tr><th>Kod</th><th>Açıklama</th><th>Miktar</th><th>Birim</th><th style={{textAlign:'right'}}>Birim fiyat</th><th>KDV %</th><th style={{textAlign:'right'}}>Toplam</th>{isEditable && <th aria-label="İşlem"/>}</tr></thead>
        <tbody>{items.map((item,index) => <tr key={item.id}>
          <td className={ui.code}>{item.productCode || '—'}</td>
          <td>{isEditable ? <div className={ui.itemInputs}><input aria-label={`${index+1}. açıklama`} className={styles.formInput} value={item.description || ''} onChange={e => changeItem(index,'description',e.target.value)}/><input aria-label={`${index+1}. kalem notu`} className={styles.formInput} placeholder="Kalem notu (isteğe bağlı)" value={item.note || ''} onChange={e => changeItem(index,'note',e.target.value)}/></div> : <><strong>{item.description || item.productName}</strong>{item.note && <small className={styles.cellSubtext}>{item.note}</small>}</>}</td>
          <td>{isEditable ? <input aria-label={`${index+1}. miktar`} className={styles.formInput} type="number" min="0.001" step="0.001" value={item.quantity} onChange={e => changeItem(index,'quantity',Number(e.target.value))}/> : item.quantity}</td>
          <td>{isEditable ? <input aria-label={`${index+1}. birim`} className={styles.formInput} value={item.unit} onChange={e => changeItem(index,'unit',e.target.value)}/> : item.unit}</td>
          <td style={{textAlign:'right'}}>{isEditable ? <input aria-label={`${index+1}. birim fiyat`} className={styles.formInput} type="number" min="0" step="0.01" value={item.price} onChange={e => changeItem(index,'price',Number(e.target.value))}/> : fmt(item.price)}</td>
          <td>{isEditable ? <input aria-label={`${index+1}. KDV`} className={styles.formInput} type="number" min="0" max="100" value={item.vatRate ?? 0} onChange={e => changeItem(index,'vatRate',Number(e.target.value))}/> : `%${item.vatRate ?? 0}`}</td>
          <td style={{textAlign:'right',fontWeight:600}}>{fmt(item.totalAmount)}</td>
          {isEditable && <td><button className={`${styles.iconBtn} ${styles.iconDanger}`} aria-label={`${index+1}. kalemi kaldır`} onClick={() => setItems(rows => rows.filter((_,i) => i !== index))}><Trash2 size={14}/></button></td>}
        </tr>)}{!items.length && <tr><td colSpan={isEditable ? 8 : 7}><div className={ui.empty}><strong>Henüz teklif kalemi yok</strong><span>Katalogdan ürün seçin veya manuel bir kalem ekleyin.</span></div></td></tr>}</tbody>
      </table></div>
    </section>

    {prodModalOpen && <DialogFrame title="Katalogdan ürün ekle" subtitle="Ürün adı veya stok koduyla arayın" icon={<Search size={20}/>} labelId="quote-product-picker-title" onClose={() => setProdModalOpen(false)}>
      <div className={styles.searchBox} style={{marginBottom:20}}><Search size={14}/><input aria-label="Katalogda ürün ara" className={styles.searchInput} placeholder="Ürün adı veya stok kodu…" value={prodSearch} onChange={e => setProdSearch(e.target.value)} autoFocus/></div>
      <section className={ui.section}><div className={styles.overflowX}><table className={styles.table}><colgroup>{[15,45,15,17,8].map((width,i) => <col key={i} style={{width:`${width}%`}}/>)}</colgroup><thead><tr><th>Kod</th><th>Ürün adı</th><th>Marka</th><th>Fiyat</th><th/></tr></thead><tbody>
        {prodsLoading ? <tr><td colSpan={5}><div className={ui.empty}>Ürünler yükleniyor…</div></td></tr> : filteredProducts.slice(0,100).map(product => <tr key={product.id}><td>{product.code}</td><td>{product.name}</td><td>{product.brand}</td><td>{product.sellPrice.toLocaleString('tr-TR')} {product.currency}</td><td><button className={styles.iconBtn} aria-label={`${product.name} ekle`} onClick={() => addProduct(product)}><Plus size={14}/></button></td></tr>)}
        {!prodsLoading && !filteredProducts.length && <tr><td colSpan={5}><div className={ui.empty}>Aramayla eşleşen ürün bulunamadı.</div></td></tr>}
      </tbody></table></div></section>
    </DialogFrame>}
  </div>;
}
