'use client';
import ListPagination from '../_components/ListPagination';
import DialogFrame from '../_components/DialogFrame';

import Link from 'next/link';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Search, Plus, Edit, Trash2, Download, RefreshCw } from 'lucide-react';
import {
  getCustomers, addCustomer, updateCustomer, deleteCustomer,
} from '@/lib/spektrotek/customerActions';
import type { CustomerSort } from '@/lib/spektrotek/customerActions';
import type { SktCustomer } from '@/lib/spektrotek/types';
import styles from '../spektrotek.module.css';

export default function SpektrotekMusteriler() {
  const [customers, setCustomers] = useState<SktCustomer[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showPassive, setShowPassive] = useState(false);
  const [sort, setSort] = useState<CustomerSort>('requests_desc');
  const [page, setPage] = useState(1);
  const limit = 15;
  const loadRequest = useRef(0);

  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<SktCustomer>>({ type: 'Tedarikçi', status: 'Active' });

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 450);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    const requestId = ++loadRequest.current;
    await Promise.resolve();
    setLoading(true);
    const res = await getCustomers({ page, limit, search: debouncedSearch, status: showPassive ? 'Passive' : 'Active', sort });
    if (requestId !== loadRequest.current) return;
    setLoadError(res.error || '');
    setCustomers(res.customers);
    setTotal(res.totalCount);
    setLoading(false);
  }, [debouncedSearch, page, showPassive, sort]);

  useEffect(() => {
    void load();
    const requestId = loadRequest.current;
    return () => { if (loadRequest.current === requestId) loadRequest.current = requestId + 1; };
  }, [load]);

  function openCreate() {
    setFormError('');
    setEditingId(null);
    setForm({ type: 'Tedarikçi', status: 'Active', name: '', phone: '', email: '', address: '', web: '', taxOffice: '', taxNumber: '', authorizedPerson: '', notes: '' });
    setModalOpen(true);
  }
  function openEdit(c: SktCustomer) { setFormError(''); setEditingId(c.id); setForm(c); setModalOpen(true); }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError('');
    try {
      const result = editingId ? await updateCustomer(editingId, form) : await addCustomer(form);
      if (!result.success) { setFormError('Firma kaydedilemedi; bilgileri ve yetkinizi kontrol edin.'); return; }
      setModalOpen(false);
      await load();
    } catch {
      setFormError('Firma kaydedilemedi. Bağlantıyı kontrol edip tekrar deneyin.');
    } finally { setSaving(false); }
  }

  async function handleDelete(id: string) {
    if (!confirm('Bu müşteriyi pasife almak istiyor musunuz?')) return;
    await deleteCustomer(id);
    load();
  }
  async function handleRecall(id: string) {
    await updateCustomer(id, { status: 'Active' });
    load();
  }

  async function syncCompanies() {
    setSyncing(true); setMessage('');
    try {
      const res = await fetch('/api/spektrotek/customers/sync', { method: 'POST' });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      setMessage(`${result.added} firma eklendi, ${result.linked} kayıt ilişkilendirildi.${result.conflicts.length ? ` ${result.conflicts.length} eşleşme inceleme bekliyor.` : ''}`);
      await load();
    } catch { setMessage('Firma eşleştirmesi tamamlanamadı. Tekrar deneyin.'); }
    finally { setSyncing(false); }
  }
  async function exportCsv() {
    const { customers: all, error } = await getCustomers({ page: 1, limit: 10000, search: debouncedSearch, status: showPassive ? 'Passive' : 'Active', sort });
    if (error) { setMessage(error); return; }
    const headers = ['Tür','Firma Adı','Yetkili','Telefon','Email','Talep Sayısı','Cari Açık (TRY)','Web','Vergi Dairesi','Vergi No','Notlar','Durum'];
    const rows = all.map(c => [c.type, c.name, c.authorizedPerson||'', c.phone, c.email, String(c.requestCount || 0), c.openBalance == null ? '' : c.openBalance.toFixed(2), c.web||'', c.taxOffice||'', c.taxNumber||'', (c.notes||'').replace(/\n/g,' '), c.status].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' })), download: 'Spektrotek-Musteriler.csv' });
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(a.href);
  }

  const totalPages = Math.ceil(total / limit);

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.title}>Müşteriler</h1>
          <p className={styles.subtitle}>Spektrotek müşteri portföyü, iletişim bilgileri ve işlem geçmişi.</p>
        </div>

      </div>

      {loadError && <div role="alert" className={styles.formError}>{loadError} <button className={styles.btn} onClick={() => void load()}>Tekrar dene</button></div>}
      {message && <p role="status" className={styles.notice}>{message}</p>}
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}><div className={styles.searchBox}>
            <Search size={15} color="var(--color-text-tertiary)" />
            <input className={styles.searchInput} aria-label="Müşteri ara" placeholder="Firma, yetkili veya e-posta ara…" value={search} onChange={e => setSearch(e.target.value)} />
          </div></div>
        <div className={styles.toolbarRight}>
          <span className={styles.listMeta}>{total.toLocaleString('tr-TR')} kayıt</span>
          <select className={styles.filterSelect} aria-label="Müşterileri sırala" value={sort} onChange={e => { setSort(e.target.value as CustomerSort); setPage(1); }}>
            <option value="balance_desc">Cari açık: Yüksekten düşüğe</option>
            <option value="balance_asc">Cari açık: Düşükten yükseğe</option>
            <option value="requests_desc">Talep sayısı: Çoktan aza</option>
            <option value="requests_asc">Talep sayısı: Azdan çoğa</option>
            <option value="name_asc">Firma adı: A–Z</option>
            <option value="name_desc">Firma adı: Z–A</option>
          </select>
          <div className={styles.segmented} role="group" aria-label="Müşteri durumu">
            <button className={!showPassive ? styles.segmentActive : ''} aria-pressed={!showPassive} onClick={() => { setShowPassive(false); setPage(1); }}>Aktif müşteriler</button>
            <button className={showPassive ? styles.segmentActive : ''} aria-pressed={showPassive} onClick={() => { setShowPassive(true); setPage(1); }}>Pasif müşteriler</button>
          </div>
          <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={exportCsv}><Download size={15} /> Dışa aktar</button>
          <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={openCreate}><Plus size={15} /> Yeni müşteri</button>
          <button className={styles.btn} disabled={syncing} onClick={syncCompanies}><RefreshCw size={14}/>{syncing ? 'Eşleştiriliyor…' : 'Talep firmalarını getir'}</button>
        </div>
      </div>

      <div className={`${styles.card} ${styles.listCard}`}>


        <div className={styles.overflowX}>
          <table className={`${styles.table} ${styles.customerTable}`}>
            <colgroup>
              <col style={{ width: '4%' }}/>
              <col style={{ width: '27%' }}/>
              <col style={{ width: '22%' }}/>
              <col style={{ width: '16%' }}/>
              <col style={{ width: '10%' }}/>
              <col style={{ width: '10%' }}/>
              <col style={{ width: '11%' }}/>
            </colgroup>
            <thead>
              <tr>
                <th>#</th>
                <th>Firma adı</th>
                <th>İletişim</th>
                <th style={{textAlign:'right'}} aria-sort={sort === 'balance_desc' ? 'descending' : sort === 'balance_asc' ? 'ascending' : 'none'}><button type="button" className={styles.sortHeading} title="Ödeme ve mahsuplar sonrası cari açık tutar (TRY)" onClick={() => { setSort(sort === 'balance_desc' ? 'balance_asc' : 'balance_desc'); setPage(1); }}>Cari açık {sort === 'balance_desc' ? '↓' : sort === 'balance_asc' ? '↑' : '↕'}</button></th>
                <th aria-sort={sort === 'requests_desc' ? 'descending' : sort === 'requests_asc' ? 'ascending' : 'none'}><button type="button" className={styles.sortHeading} onClick={() => { setSort(sort === 'requests_desc' ? 'requests_asc' : 'requests_desc'); setPage(1); }}>Talep sayısı {sort === 'requests_desc' ? '↓' : sort === 'requests_asc' ? '↑' : '↕'}</button></th>
                <th>Notlar</th>
                <th style={{ textAlign: 'right' }}>İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: 24, color: 'var(--color-text-tertiary)' }}>Yükleniyor…</td></tr>
              ) : customers.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--color-text-tertiary)' }}>Kayıt bulunamadı.</td></tr>
              ) : customers.map((c, index) => (
                <tr key={c.id} style={{ opacity: c.status === 'Passive' ? 0.55 : 1 }}>
                  <td className={styles.rowNumber}>{(page - 1) * limit + index + 1}</td>
                  <td>
                    <div className={styles.companyCell}>
                      <div className={styles.companyName}>
                        <Link href={`/laboratuvar/spektrotek/musteriler/${c.id}`}>{c.name}</Link>
                        <span className={styles.cellSubtext}>{c.type}{c.authorizedPerson ? ` · ${c.authorizedPerson}` : ''}</span>
                      </div>
                    </div>
                  </td>
                  <td><div className={styles.contactCell}>
                    {c.email && <a href={`mailto:${c.email}`} title={c.email}>{c.email}</a>}
                    {c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}
                    {!c.email && !c.phone && <span className={styles.cellSubtext}>İletişim eklenmemiş</span>}
                  </div></td>
                  <td className={styles.balanceAmount} title={c.openBalance == null ? 'Cari eşleşmesini kontrol edin' : 'TRY · ödeme ve mahsuplar sonrası'}>{c.openBalance == null ? '—' : new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(c.openBalance)}</td>
                  <td><span className={styles.requestCount}>{c.requestCount || 0}</span></td>
                  <td className={styles.mutedCell} title={c.notes}>{c.notes ? (c.notes.length > 65 ? `${c.notes.slice(0,65)}…` : c.notes) : '—'}</td>
                  <td>
                    <div className={styles.rowActions}>
                      <button className={styles.iconBtn} title="Müşteriyi düzenle" aria-label={`${c.name} düzenle`} onClick={() => openEdit(c)}><Edit size={14} /></button>
                      {showPassive
                        ? <button className={styles.iconBtn} onClick={() => handleRecall(c.id)} title="Aktive et" aria-label={`${c.name} aktive et`}><Plus size={14} /></button>
                        : <button className={`${styles.iconBtn} ${styles.iconDanger}`} title="Pasife al" aria-label={`${c.name} pasife al`} onClick={() => handleDelete(c.id)}><Trash2 size={14} /></button>
                      }
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ListPagination className={styles.pagination} page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
      </div>

      {modalOpen && (
        <DialogFrame compact title={editingId ? 'Müşteriyi düzenle' : 'Yeni müşteri'} subtitle="Firma ve iletişim bilgileri" labelId="customer-editor-title" busy={saving} onClose={() => setModalOpen(false)}>
            <form onSubmit={handleSave} className={styles.formGrid2}>
              {formError && <p role="alert" className={`${styles.formError} ${styles.fullSpan}`}>{formError}</p>}
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="customer-type">Tür</label>
                <select id="customer-type" className={styles.formSelect} value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
                  {['Hastane','Üniversite','Özel Lab.','Fabrika','Tedarikçi','Bayi','Müşteri','Diğer'].map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="customer-name">Firma Adı *</label>
                <input id="customer-name" className={styles.formInput} required value={form.name || ''} onChange={e => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="customer-authorizedPerson">Yetkili Kişi</label>
                <input id="customer-authorizedPerson" className={styles.formInput} value={form.authorizedPerson || ''} onChange={e => setForm({ ...form, authorizedPerson: e.target.value })} />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="customer-phone">Telefon</label>
                <input id="customer-phone" className={styles.formInput} value={form.phone || ''} onChange={e => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="customer-email">E-posta</label>
                <input id="customer-email" className={styles.formInput} type="email" value={form.email || ''} onChange={e => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="customer-web">Web Sitesi</label>
                <input id="customer-web" className={styles.formInput} value={form.web || ''} onChange={e => setForm({ ...form, web: e.target.value })} />
              </div>
              <div className={`${styles.formGroup} ${styles.fullSpan}`}>
                <label className={styles.formLabel} htmlFor="customer-address">Adres</label>
                <input id="customer-address" className={styles.formInput} value={form.address || ''} onChange={e => setForm({ ...form, address: e.target.value })} />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="customer-taxOffice">Vergi Dairesi</label>
                <input id="customer-taxOffice" className={styles.formInput} value={form.taxOffice || ''} onChange={e => setForm({ ...form, taxOffice: e.target.value })} />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="customer-taxNumber">Vergi No</label>
                <input id="customer-taxNumber" className={styles.formInput} value={form.taxNumber || ''} onChange={e => setForm({ ...form, taxNumber: e.target.value })} />
              </div>
              <div className={`${styles.formGroup} ${styles.fullSpan}`}>
                <label className={styles.formLabel} htmlFor="customer-notes">Notlar</label>
                <textarea id="customer-notes" className={styles.formTextarea} value={form.notes || ''} onChange={e => setForm({ ...form, notes: e.target.value })} />
              </div>
              <div className={styles.formActions}>
                <button type="button" className={styles.btn} disabled={saving} onClick={() => setModalOpen(false)}>İptal</button>
                <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>{editingId ? 'Güncelle' : 'Kaydet'}</button>
              </div>
            </form>
        </DialogFrame>
      )}
    </div>
  );
}
