'use client';

import { useEffect, useId, useState } from 'react';
import { FileText, PackagePlus, Plus, Search, Trash2 } from 'lucide-react';
import { getQuoteCatalog } from '@/lib/spektrotek/catalogActions';
import { createCustomerQuote } from '@/lib/spektrotek/quoteActions';
import { getCustomers } from '@/lib/spektrotek/customerActions';
import type { SktCustomer, SktProduct, SktQuoteItem } from '@/lib/spektrotek/types';
import DialogFrame from './DialogFrame';
import { DEFAULT_QUOTE_NOTES } from '@/lib/spektrotek/quoteTerms';
import styles from '../spektrotek.module.css';
import ui from './dialogs.module.css';

const manual = (): SktQuoteItem => ({ id: crypto.randomUUID(), quoteId: '', productId: 0, productName: '', productCode: '', description: '', quantity: 1, unit: 'Adet', price: 0, vatRate: 20, amount: 0, vatAmount: 0, totalAmount: 0 });

function CustomerPicker({ customers, value, onChange }: { customers: SktCustomer[]; value: string; onChange: (id: string) => void }) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const chosen = customers.find(customer => customer.id === value);
  const options = customers.filter(customer => customer.name.toLocaleLowerCase('tr-TR').includes(query.toLocaleLowerCase('tr-TR'))).slice(0, 30);
  function select(customer: SktCustomer) { onChange(customer.id); setQuery(customer.name); setOpen(false); }
  return <div className={ui.picker}>
    <input id="new-quote-customer" role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined} className={styles.formInput} placeholder="Firma adını yazarak arayın…" autoComplete="off" value={open ? query : chosen?.name || query} onFocus={() => { setQuery(''); setActive(0); setOpen(true); }} onBlur={() => setOpen(false)} onChange={event => { setQuery(event.target.value); onChange(''); setActive(0); setOpen(true); }} onKeyDown={event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); setActive(index => Math.max(0, Math.min(options.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))); }
      else if (event.key === 'Enter' && open) { event.preventDefault(); if (options[active]) select(options[active]); }
      else if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
    }}/>
    {open && <div id={listId} className={ui.pickerList} role="listbox" aria-label="Müşteri sonuçları">{options.map((customer, index) => <div key={customer.id} id={`${listId}-${index}`} role="option" aria-selected={active === index} className={`${ui.pickerOption} ${active === index ? ui.pickerActive : ''}`} onMouseDown={event => event.preventDefault()} onClick={() => select(customer)}>{customer.name}</div>)}{!options.length && <p className={ui.hint}>Eşleşen müşteri bulunamadı.</p>}</div>}
  </div>;
}

export default function QuoteComposer({ customer, onClose, onCreated }: { customer?: SktCustomer; onClose: () => void; onCreated: (id: string) => void }) {
  const formId = useId();
  const [customers, setCustomers] = useState<SktCustomer[]>([]);
  const [customerId, setCustomerId] = useState(customer?.id || '');
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState<SktProduct[]>([]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [notes, setNotes] = useState(DEFAULT_QUOTE_NOTES);
  const [items, setItems] = useState<SktQuoteItem[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (!customer) void getCustomers({ page: 1, limit: 10000, status: 'Active' }).then(result => { if (!cancelled) { setCustomers(result.customers); if (result.error) setError(result.error); } });
    return () => { cancelled = true; };
  }, [customer]);
  useEffect(() => {
    if (search.trim().length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setBusy(true);
      try { const rows = await getQuoteCatalog(search); if (!cancelled) setProducts(rows); }
      catch { if (!cancelled) setError('Ürün kataloğu alınamadı. Manuel kalem ekleyebilir veya tekrar arayabilirsiniz.'); }
      finally { if (!cancelled) setBusy(false); }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [search]);
  const update = (index: number, patch: Partial<SktQuoteItem>) => setItems(rows => rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  const subtotal = items.reduce((sum, row) => sum + row.price * row.quantity, 0);
  const vat = items.reduce((sum, row) => sum + row.price * row.quantity * row.vatRate / 100, 0);
  const money = (value: number) => `${value.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  function add(product: SktProduct) {
    const different = items.length > 0 && product.currency !== currency;
    if (!items.length) setCurrency(product.currency);
    if (different) setError(`Seçilen ürün ${product.currency} cinsinden fiyatlı. ${currency} birim fiyatını girin.`);
    setItems(rows => [...rows, { ...manual(), catalogId: Number(product.id), productName: product.name, description: product.name, productCode: product.code, brand: product.brand, unit: product.unit, price: different ? 0 : product.sellPrice, vatRate: product.vat ?? 20 }]);
    setNotice(`${product.name} teklife eklendi.${!items.length && product.currency !== currency ? ` Teklif para birimi ${product.currency} olarak ayarlandı.` : ''}`);
    setSearch(''); setProducts([]); setBusy(false);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (saving) return;
    setSaving(true); setError('');
    try {
      if (!customerId) throw new Error('Listeden bir müşteri seçin.');
      const result = await createCustomerQuote(Number(customerId), { currency, notes }, items);
      onCreated(result.quoteId);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Teklif oluşturulamadı.'); }
    finally { setSaving(false); }
  }
  return <DialogFrame title="Yeni teklif" subtitle={customer?.name || 'Müşteri seçin, kalemleri ekleyin ve tutarları kontrol edin'} icon={<FileText size={20}/>} labelId="quote-composer-title" busy={saving} onClose={onClose} footer={<>
    <span className={ui.footerHint}>{items.length} kalem · {money(subtotal + vat)}<br/>Teklifi oluşturduğunuzda taslak olarak kaydedilir.</span>
    <div className={ui.footerActions}><button className={styles.btn} type="button" disabled={saving} onClick={onClose}>Vazgeç</button><button type="submit" form={formId} className={`${styles.btn} ${styles.btnPrimary}`} disabled={saving || !items.length || !customerId}>{saving ? 'Kaydediliyor…' : 'Teklifi oluştur'}</button></div>
  </>}>
    <form id={formId} className={ui.composer} onSubmit={save}>
      {error && <p role="alert" className={styles.formError}>{error}</p>}
      <section className={ui.section}>
        <div className={ui.sectionHeader}><h3>Müşteri ve teklif bilgileri</h3></div>
        <div className={`${ui.sectionBody} ${styles.formGrid2}`}>
          <div className={styles.formGroup}><label className={styles.formLabel} htmlFor="new-quote-customer">Müşteri *</label>{customer ? <input id="new-quote-customer" className={styles.formInput} readOnly value={customer.name}/> : <CustomerPicker customers={customers} value={customerId} onChange={setCustomerId}/>}</div>
          <div className={styles.formGroup}><label className={styles.formLabel} htmlFor="new-quote-currency">Para birimi</label><select id="new-quote-currency" className={styles.formSelect} value={currency} onChange={event => { setCurrency(event.target.value); if (items.length) setError('Para birimi değişti. Kalemlerin birim fiyatlarını kontrol edin; otomatik döviz dönüşümü yapılmaz.'); }}>{['EUR','USD','TRY','GBP'].map(value => <option key={value}>{value}</option>)}</select></div>
        </div>
      </section>
      <div className={ui.composerLayout}>
        <div className={ui.composerMain}>
          <section className={ui.section}>
            <div className={ui.sectionHeader}><div><h3>Teklif kalemleri</h3><p>{items.length} / 100 kalem</p></div><button type="button" className={styles.btn} disabled={items.length >= 100} onClick={() => { setItems(rows => [...rows, manual()]); setNotice('Manuel kalem eklendi. Ürün adını ve fiyatını girin.'); }}><Plus size={14}/> Manuel kalem</button></div>
            <div className={ui.catalog}><label htmlFor="quote-product-search">Katalogdan ürün ekle</label><div className={styles.searchBox} style={{width:'100%'}}><Search size={15}/><input id="quote-product-search" className={styles.searchInput} placeholder="Ürün adı veya stok kodu…" value={search} onChange={event => { setSearch(event.target.value); setProducts([]); setBusy(false); }}/></div>
              {search.trim().length < 2 ? <p className={ui.hint}>Aramak için en az 2 karakter yazın. Katalog dışı ürünler için manuel kalem ekleyebilirsiniz.</p> : <div className={ui.catalogResults}>{busy ? <p role="status" className={ui.hint}>Katalogda aranıyor…</p> : products.map(product => <button type="button" key={product.id} disabled={items.length >= 100} onClick={() => add(product)}><span><strong>{product.code}</strong><br/>{product.name}</span><small>{product.sellPrice.toLocaleString('tr-TR')} {product.currency} <Plus size={14}/></small></button>)}{!busy && !products.length && <p className={ui.hint}>Eşleşen ürün bulunamadı. Aramayı değiştirin veya manuel kalem ekleyin.</p>}</div>}
              {notice && <p role="status" className={ui.added}>{notice}</p>}
            </div>
            <div className={styles.overflowX}><table className={`${styles.table} ${ui.composerItems}`}><colgroup>{[32,10,10,15,9,18,6].map((width,index) => <col key={index} style={{width:`${width}%`}}/>)}</colgroup><thead><tr><th>Ürün / stok kodu</th><th>Miktar</th><th>Birim</th><th>Birim fiyat</th><th>KDV %</th><th>Toplam</th><th aria-label="İşlem"/></tr></thead><tbody>
              {items.map((item,index) => <tr key={item.id}>
                <td data-label="Ürün / açıklama"><div className={ui.itemInputs}><input aria-label={`${index+1}. ürün adı`} className={styles.formInput} required maxLength={500} placeholder="Ürün / açıklama" value={item.productName || ''} onChange={event => update(index,{productName:event.target.value,description:event.target.value})}/><input aria-label={`${index+1}. stok kodu`} className={styles.formInput} placeholder="Stok kodu (isteğe bağlı)" value={item.productCode || ''} onChange={event => update(index,{productCode:event.target.value})}/></div></td>
                <td data-label="Miktar"><input aria-label={`${index+1}. miktar`} className={styles.formInput} required type="number" min="0.001" step="0.001" value={item.quantity} onChange={event => update(index,{quantity:Number(event.target.value)})}/></td>
                <td data-label="Birim"><input aria-label={`${index+1}. birim`} className={styles.formInput} required value={item.unit} onChange={event => update(index,{unit:event.target.value})}/></td>
                <td data-label="Birim fiyat"><input aria-label={`${index+1}. birim fiyat`} className={styles.formInput} required type="number" min="0" step="0.01" value={item.price} onChange={event => update(index,{price:Number(event.target.value)})}/></td>
                <td data-label="KDV %"><input aria-label={`${index+1}. KDV`} className={styles.formInput} required type="number" min="0" max="100" step="0.01" value={item.vatRate} onChange={event => update(index,{vatRate:Number(event.target.value)})}/></td>
                <td data-label="Toplam">{money(item.quantity * item.price * (1 + item.vatRate / 100))}</td>
                <td><button type="button" aria-label={`${index+1}. kalemi kaldır`} className={`${styles.iconBtn} ${styles.iconDanger}`} onClick={() => setItems(rows => rows.filter((_,i) => i !== index))}><Trash2 size={14}/></button></td>
              </tr>)}
              {!items.length && <tr><td colSpan={7}><div className={ui.empty}><PackagePlus size={28} strokeWidth={1.4}/><strong>İlk teklif kalemini ekleyin</strong><span>Katalogda arayın veya manuel kalem oluşturun.<br/>Tutarlar eklediğiniz kalemlere göre hesaplanır.</span></div></td></tr>}
            </tbody></table></div>
          </section>
          <section className={ui.section}><div className={ui.sectionHeader}><h3>Teklif koşulları</h3><span>İsteğe bağlı</span></div><div className={ui.sectionBody}><label className={styles.formLabel} htmlFor="new-quote-notes">Ödeme, teslimat ve diğer notlar</label><textarea id="new-quote-notes" className={styles.formTextarea} rows={4} maxLength={10000} placeholder="Ödeme koşulları, teslim süresi veya müşteriye iletilecek notlar…" value={notes} onChange={event => setNotes(event.target.value)}/></div></section>
        </div>
        <aside className={ui.composerAside}><section className={ui.section}><div className={ui.sectionHeader}><h3>Teklif özeti</h3></div><div className={ui.sectionBody}><div className={ui.summaryRows}><div><span>Toplam</span><strong>{money(subtotal)}</strong></div><div><span>KDV</span><strong>{money(vat)}</strong></div><div className={ui.grandTotal}><span>Genel toplam</span><strong>{money(subtotal + vat)}</strong></div></div><p className={ui.summaryNote}>{items.length} kalem · Tüm tutarlar {currency} cinsindendir. Kaydetmeden önce fiyatları ve vergi oranlarını kontrol edin.</p></div></section></aside>
      </div>
    </form>
  </DialogFrame>;
}
