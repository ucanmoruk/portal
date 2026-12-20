'use client';
import ListPagination from '../_components/ListPagination';
import QuoteComposer from '../_components/QuoteComposer';
import RecordDialog,{type PreviewRecord} from '../_components/RecordDialog';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Edit, Copy, Printer } from 'lucide-react';
import { getQuotes, updateQuoteStatus, createRevision } from '@/lib/spektrotek/quoteActions';
import type { SktQuote } from '@/lib/spektrotek/types';
import styles from '../spektrotek.module.css';

const STATUS_OPTIONS = ['Hazırlanıyor', 'Teklif İletildi', 'Yayında', 'Revize', 'Onaylandı', 'Reddedildi', 'İptal'];

function statusStyle(s: string): React.CSSProperties {
  const v = (s || '').toLowerCase();
  if (v.includes('onay'))                           return { background: '#dcfce7', color: '#15803d' };
  if (v.includes('red') || v.includes('iptal'))     return { background: '#fee2e2', color: '#991b1b' };
  if (v.includes('iletildi') || v === 'yayında')    return { background: '#dbeafe', color: '#1d4ed8' };
  if (v.includes('hazır') || v.includes('revize'))  return { background: '#fef3c7', color: '#b45309' };
  return { background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)' };
}

export default function SpektrotekTeklifler() {
  const router = useRouter();

  const [creating,setCreating] = useState(false);
  const [preview,setPreview] = useState<PreviewRecord|null>(null);
  const [quotes, setQuotes]     = useState<SktQuote[]>([]);
  const [total, setTotal]       = useState(0);
  const [loading, setLoading]   = useState(true);

  const [search, setSearch]               = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter]   = useState('');
  const [page, setPage]                   = useState(1);
  const limit = 15;

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 450);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    const data = await getQuotes({ page, limit, search: debouncedSearch, status: statusFilter || undefined });
    setQuotes(data.quotes);
    setTotal(data.totalCount);
    setLoading(false);
  }, [debouncedSearch, page, statusFilter]);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  async function handleStatusChange(id: string, newStatus: string) {
    setQuotes(prev => prev.map(q => q.id === id ? { ...q, status: newStatus } : q));
    await updateQuoteStatus(id, newStatus);
  }

  async function handleRevision(quoteId: string) {
    if (!confirm('Bu teklifin yeni bir revizyonunu oluşturmak istediğinize emin misiniz?')) return;
    const res = await createRevision(quoteId);
    if (res.success && res.newQuoteId) {
      alert('Yeni revizyon oluşturuldu.');
      setPreview({kind:'quote',id:String(res.newQuoteId)});
    } else {
      alert('Revizyon oluşturulamadı.');
    }
  }

  function handlePrint(quoteId: string) {
    window.open(`/spektrotek-teklif-yazdir/${quoteId}`, '_blank');
  }

  const totalPages = Math.ceil(total / limit);

  return (
    <div className={styles.page}>
      {creating&&<QuoteComposer onClose={()=>setCreating(false)} onCreated={id=>{setCreating(false);setPreview({kind:'quote',id});void load();}}/>}
      <RecordDialog key={preview?`${preview.kind}:${preview.id}`:'closed'} record={preview} onClose={()=>{setPreview(null);void load();}}/>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.title}>Teklifler</h1>
          <p className={styles.subtitle}>Tekliflerinizi hazırlıktan onaya kadar tek bir yerden yönetin.</p>
        </div>

      </div>

      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}><div className={styles.searchBox}>
            <Search size={15} color="var(--color-text-tertiary)" />
            <input
              className={styles.searchInput}
              placeholder="Teklif no, firma veya plasiyer ara..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div></div>
        <div className={styles.toolbarRight}>
          <span className={styles.listMeta}>{total.toLocaleString('tr-TR')} kayıt</span>
          <select className={styles.filterSelect} value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">Tüm Durumlar</option>
            {STATUS_OPTIONS.map(s => <option key={s}>{s}</option>)}
          </select>
          <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={()=>setCreating(true)}>+ Yeni teklif</button>
        </div>
      </div>

      <div className={`${styles.card} ${styles.listCard}`}>


        <div className={styles.overflowX}>
          <table className={styles.table}>
            <colgroup>
              <col style={{ width: '12%' }}/>
              <col style={{ width: '10%' }}/>
              <col style={{ width: '10%' }}/>
              <col style={{ width: '20%' }}/>
              <col style={{ width: '10%' }}/>
              <col style={{ width: '13%' }}/>
              <col style={{ width: '15%' }}/>
              <col style={{ width: '10%' }}/>
            </colgroup>
            <thead>
              <tr>
                <th>Teklif No</th>
                <th>Talep No</th>
                <th>Tarih</th>
                <th>Firma</th>
                <th>Plasiyer</th>
                <th>Tutar</th>
                <th>Durum</th>
                <th>İşlem</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: 24, color: 'var(--color-text-tertiary)' }}>Yükleniyor…</td></tr>
              ) : quotes.length === 0 ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--color-text-tertiary)' }}>Kayıt bulunamadı.</td></tr>
              ) : quotes.map(q => (
                <tr key={q.id} style={{ cursor: 'pointer' }} onClick={() => setPreview({kind:'quote',id:String(q.id)})}>
                  <td className={styles.money} style={{ fontWeight: 700 }}>#{q.quoteNo}/{q.rev ?? 0}</td>
                  <td style={{ fontSize: '0.8rem' }}>{q.requestDisplayNo ? `#${q.requestDisplayNo}` : '—'}</td>
                  <td style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                    {q.date ? new Date(q.date).toLocaleDateString('tr-TR') : ''}
                  </td>
                  <td style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }} title={q.customerName}>
                    {q.customerName}
                  </td>
                  <td style={{ fontSize: '0.8rem', maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={q.salesPersonName}>
                    {q.salesPersonName}
                  </td>
                  <td className={styles.money} style={{ fontWeight: 700 }}>
                    {q.amount != null ? q.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 }) : '—'} {q.currency}
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    <select
                      value={q.status}
                      onChange={e => handleStatusChange(q.id, e.target.value)}
                      style={{
                        padding: '3px 8px', borderRadius: 12, border: 'none',
                        fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', width: '100%',
                        ...statusStyle(q.status),
                      }}
                    >
                      {STATUS_OPTIONS.map(s => <option key={s}>{s}</option>)}
                      {!STATUS_OPTIONS.includes(q.status) && <option value={q.status}>{q.status}</option>}
                    </select>
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button className={styles.iconBtn}
                        onClick={() => setPreview({kind:'quote',id:String(q.id)})} title="Düzenle">
                        <Edit size={13} />
                      </button>
                      <button className={styles.iconBtn}
                        onClick={() => handleRevision(q.id)} title="Revizyon Oluştur">
                        <Copy size={13} />
                      </button>
                      <button className={styles.iconBtn}
                        onClick={() => handlePrint(q.id)} title="Yazdır">
                        <Printer size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ListPagination className={styles.pagination} page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
      </div>
    </div>
  );
}
