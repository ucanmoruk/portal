'use client';
import Link from 'next/link';
import ListPagination from '../../_components/ListPagination';
import { serviceTypes, serviceStatuses, serviceDetails, type ServiceRecord } from '@/lib/spektrotek/serviceReport';
import { formatQuantity } from '@/lib/formatQuantity';
import QuoteComposer from '../../_components/QuoteComposer';
import RecordDialog,{type PreviewRecord} from '../../_components/RecordDialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Building2, Mail, Phone, Plus, FileText, Wrench, Package, Pencil, Search, X } from 'lucide-react';
import type { readCustomerWorkspace } from '@/lib/spektrotek/customerWorkspace';
import { updateCustomer } from '@/lib/spektrotek/customerActions';
import KysRequestFields,{emptyRequestItem,type KysRequestDraft} from '../../../kys/talep-listesi/KysRequestFields';
import OrderInvoiceForm from '../../../kys/talep-listesi/OrderInvoiceForm';
import styles from '../../spektrotek.module.css';
import ui from './workspace.module.css';

type Data = Awaited<ReturnType<typeof readCustomerWorkspace>>;
type Tab = 'overview' | 'profile' | 'requests' | 'quotes' | 'orders' | 'services' | 'invoices';
type Kind = 'request' | 'quote' | 'order' | 'service' | 'invoice' | 'profile';
const tabs: [Tab,string][] = [['overview','Genel bakış'],['profile','Profil'],['requests','Talepler'],['quotes','Teklifler'],['orders','Siparişler'],['services','Servis raporları'],['invoices','Faturalar']];
const date = (v: unknown) => v ? new Date(String(v)).toLocaleDateString('tr-TR') : '—';
const money = (v: unknown, currency = 'TRY') => `${Number(v || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date());
export default function CustomerWorkspace({ id, can }: { id: number; can: Record<string,boolean> }) {
  const [quoteOpen,setQuoteOpen] = useState(false);
  const [preview,setPreview] = useState<PreviewRecord|null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [data,setData] = useState<Data | null>(null);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(true);
  const [tab,setTab] = useState<Tab>('overview');
  const [modal,setModal] = useState<Kind | null>(null);
  const [saving,setSaving] = useState(false);
  const [formError,setFormError] = useState('');
  const [query,setQuery] = useState('');
  const [page,setPage] = useState(1);
  const [form,setForm] = useState({ subject:'',description:'',requestId:'',device:'',serial:'',workDone:'',parts:'',technician:'',date:today(),requestKey:'',orderId:'',serviceType:'Arıza',status:'Tamamlandı',issue:'',recommendations:'',contact:'',location:'',nextServiceDate:'' });
  const [order,setOrder] = useState<KysRequestDraft>({firmaAdi:'',talepTuru:'Sipariş',notlar:'',teknikSartname:'',kalemler:[{...emptyRequestItem}]});
  const [items,setItems] = useState([{name:'',code:'',quantity:1}]);
  const [profile,setProfile] = useState<Data['customer'] | null>(null);
  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`/api/spektrotek/customers/${id}`, { cache:'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Bilgiler alınamadı.');
      setData(json);
    } catch(e) { setError(e instanceof Error ? e.message : 'Bilgiler alınamadı.'); }
    finally { setLoading(false); }
  },[id]);
  useEffect(() => { void load(); },[load]);
  useEffect(() => {
    if (!modal) return;
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  },[modal]);
  const [editingServiceId,setEditingServiceId] = useState<number | null>(null);
  function editService(report: ServiceRecord) {
    setPreview(null);
    open('service');
    setEditingServiceId(report.ID);
    setForm(current => ({
      ...current, ...serviceDetails(report.DetailsJson),
      date: report.ReportDate, device: report.Device, serial: report.SerialNo ?? '',
      technician: report.Technician ?? '', workDone: report.WorkDone, parts: report.Parts ?? '',
    }));
  }
  function open(kind:Kind) {
    setEditingServiceId(null);
    if(kind==='quote'){setQuoteOpen(true);return;}
    setFormError('');setModal(kind);setProfile(data?.customer || null);
    setForm({subject:'',description:'',requestId:'',device:'',serial:'',workDone:'',parts:'',technician:'',date:today(),requestKey:crypto.randomUUID(),orderId:'',serviceType:'Arıza',status:'Tamamlandı',issue:'',recommendations:'',contact:data?.customer.authorizedPerson||'',location:data?.customer.address||'',nextServiceDate:''});
    setItems([{name:'',code:'',quantity:1}]);
    setOrder({firmaAdi:data?.customer.name||'',talepTuru:'Sipariş',notlar:'',teknikSartname:'',kalemler:[{...emptyRequestItem}]});
  }
  async function save(e:React.FormEvent) {
    e.preventDefault();if (saving) return;setSaving(true);setFormError('');
    try {
      if (modal === 'profile' && profile) {
        const result = await updateCustomer(String(id),profile);
        if (!result.success) throw new Error('Profil kaydedilemedi.');
      } else {
        const res = await fetch(`/api/spektrotek/customers/${id}`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,items,order,kind:modal,serviceId:modal==='service'?editingServiceId??undefined:undefined})});
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || 'Kayıt oluşturulamadı.');
        if (result.serviceId) setPreview({kind:'service',id:String(result.serviceId)});
        if (result.quoteId) { window.location.assign(`/laboratuvar/spektrotek/teklifler/${result.quoteId}`);return; }
      }
      const destination:Record<string,Tab> = {request:'requests',quote:'quotes',order:'orders',service:'services',profile:'profile'};
      setTab(destination[modal || ''] || 'overview');setPage(1);setQuery('');setModal(null);await load();
    } catch(e) { setFormError(e instanceof Error ? e.message : 'Kayıt oluşturulamadı.'); }
    finally { setSaving(false); }
  }
  if (loading) return <div className={styles.page} aria-busy="true">Müşteri bilgileri yükleniyor…</div>;
  if (!data || error) return <div className={styles.page}><p role="alert">{error || 'Müşteri bulunamadı.'}</p><button className={styles.btn} onClick={load}>Tekrar dene</button></div>;
  const c = data.customer;
  const source = tab === 'requests' ? data.requests : tab === 'quotes' ? data.quotes : tab === 'orders' ? data.orders : tab === 'services' ? data.services : data.invoices;
  const filtered = source.filter(row => Object.values(row).some(value => String(value ?? '').toLocaleLowerCase('tr-TR').includes(query.toLocaleLowerCase('tr-TR'))));
  const rows = filtered.slice((page-1)*15,page*15);
  const counts:Partial<Record<Tab,number>> = {requests:data.requests.length,quotes:data.quotes.length,orders:data.orders.length,services:data.services.length,invoices:data.invoices.length};
  const actions: {kind:Kind;label:string;permission:string;icon:typeof Plus}[] = [
    {kind:'request',label:'Talep oluştur',permission:'spektrotek.talepler',icon:Plus},
    {kind:'quote',label:'Teklif oluştur',permission:'spektrotek.teklifler',icon:FileText},
    {kind:'order',label:'Sipariş oluştur',permission:'laboratuvar.kys.talep-listesi',icon:Package},
    {kind:'service',label:'Servis raporu oluştur',permission:'spektrotek.servis',icon:Wrench},
    {kind:'invoice',label:'Fatura oluştur',permission:'spektrotek.faturalar',icon:FileText},
  ];
  const labels:Record<Kind,string> = {request:'Talep oluştur',quote:'Teklif oluştur',order:'Sipariş oluştur',service:'Servis raporu oluştur',invoice:'Fatura oluştur',profile:'Profili düzenle'};
  const field = (key:keyof typeof form,label:string,type='text',required=false) => <div className={styles.formGroup}><label className={styles.formLabel} htmlFor={key}>{label}</label><input autoFocus={key==='subject'} id={key} className={styles.formInput} type={type} required={required} maxLength={key==='subject'||key==='device'||key==='location'?300:key==='technician'||key==='contact'?200:150} value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})}/></div>;
  const textarea = (key:'description'|'workDone'|'parts'|'issue'|'recommendations',label:string,required=false) => <div className={`${styles.formGroup} ${styles.fullSpan}`}><label className={styles.formLabel} htmlFor={key}>{label}</label><textarea id={key} className={styles.formTextarea} required={required} maxLength={10000} value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})}/></div>;
  return <div className={styles.page}>
    <Link href="/laboratuvar/spektrotek/musteriler" className={ui.back}><ArrowLeft size={15}/> Müşteriler</Link>
    <header className={ui.hero}>
      <div className={ui.avatar}><Building2 size={28}/></div><div className={ui.heroText}><div className={ui.eyebrow}>SPEKTROTEK · MÜŞTERİ</div><h1 className={styles.title}>{c.name}</h1><p className={styles.subtitle}>{c.type} · {c.authorizedPerson || 'Yetkili kişi eklenmemiş'}</p><div className={ui.contact}>{c.email && <a href={`mailto:${c.email}`}><Mail size={14}/>{c.email}</a>}{c.phone && <a href={`tel:${c.phone}`}><Phone size={14}/>{c.phone}</a>}</div></div>
      <div className={ui.balanceBox}><span>Cari açık tutar</span><strong>{c.openBalance == null ? '—' : money(c.openBalance)}</strong><small>{c.openBalance == null ? 'Cari eşleşmesini kontrol edin' : 'Ödeme ve mahsuplar sonrası'}</small></div>
      <button className={styles.btn} onClick={()=>open('profile')}><Pencil size={14}/> Profili düzenle</button>
    </header>
    <div className={ui.actions}>{actions.filter(a=>can[a.permission]&&(a.kind!=='invoice'||can['laboratuvar.kys.talep-listesi'])).map(a=><button key={a.kind} className={`${styles.btn} ${a.kind==='request'?styles.btnPrimary:''}`} onClick={()=>open(a.kind)}><a.icon size={15}/>{a.label}</button>)}</div>
    <nav className={ui.tabs} aria-label="Müşteri bölümleri">{tabs.map(([key,label])=><button key={key} aria-current={tab===key?'page':undefined} className={tab===key?ui.activeTab:''} onClick={()=>{setTab(key);setQuery('');setPage(1);}}>{label}{counts[key]!==undefined && <span>{counts[key]}</span>}</button>)}</nav>
    {tab==='overview' && <>
      <div className={styles.metrics}>{(['requests','quotes','orders','services'] as Tab[]).map(key=><button key={key} className={`${styles.metricCard} ${styles.metricBlue} ${ui.metric}`} onClick={()=>{setTab(key);setQuery('');setPage(1);}}><span className={styles.metricLabel}>{tabs.find(t=>t[0]===key)?.[1]}</span><strong className={styles.metricValue}>{counts[key]}</strong><span className={styles.metricHint}>Kayıtları görüntüle →</span></button>)}</div>
      <section className={styles.contentCard}><h2 className={ui.sectionTitle}>Son talepler</h2>{data.requests.length ? data.requests.slice(0,5).map(r=><button className={ui.activity} onClick={()=>setPreview({kind:'request',id:`db-${r.ID}`})} key={r.ID}><span><strong>{r.Kaynak || `Talep #${r.TalepNo}`}</strong><small>{date(r.Tarih)}</small></span><span className={styles.badge}>{r.Durum}</span></button>):<p className={ui.empty}>Henüz talep yok. İlk talebi yukarıdan oluşturabilirsiniz.</p>}</section>
      <section className={styles.contentCard}><h2 className={ui.sectionTitle}>Müşteri bilgileri</h2><p>{c.address || 'Adres bilgisi henüz eklenmemiş.'}</p><p className={styles.subtitle}>{c.taxOffice || 'Vergi dairesi eklenmemiş'} · {c.taxNumber || 'Vergi numarası eklenmemiş'}</p></section>
    </>}
    {tab==='profile' && <>
      <section className={styles.contentCard}><h2 className={ui.sectionTitle}>Firma profili</h2><dl className={ui.details}>{[['Firma adı',c.name],['Yetkili kişi',c.authorizedPerson],['Telefon',c.phone],['E-posta',c.email],['Adres',c.address],['Web sitesi',c.web],['Vergi dairesi',c.taxOffice],['Vergi numarası',c.taxNumber],['Notlar',c.notes]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||'—'}</dd></div>)}</dl></section>
      <section className={styles.contentCard}><h2 className={ui.sectionTitle}>Daha önce alınan cihaz ve parçalar</h2><p className={styles.subtitle}>Tamamlanan Spektrotek siparişlerindeki ürünler.</p><div className={styles.overflowX}><table className={styles.table}><thead><tr><th>Ürün / parça</th><th>Kod</th><th>Marka</th><th>Miktar</th><th>Sipariş</th></tr></thead><tbody>{data.purchases.map(r=><tr key={r.ID}><td>{r.MalzemeAdi}</td><td>{r.Kod||'—'}</td><td>{r.Marka||'—'}</td><td>{formatQuantity(r.Miktar)} {r.Birim}</td><td>{r.TalepNo}</td></tr>)}{!data.purchases.length&&<tr><td colSpan={5} className={ui.empty}>Tamamlanan siparişlere bağlı ürün bulunmuyor.</td></tr>}</tbody></table></div></section>
    </>}
    {!['overview','profile'].includes(tab) && <section className={`${styles.card} ${ui.recordsCard}`}>
      <div className={`${styles.toolbar} ${ui.recordsToolbar}`}><div className={styles.toolbarLeft}><h2 className={ui.sectionTitle}>{tabs.find(t=>t[0]===tab)?.[1]}</h2><span className={styles.listMeta}>{filtered.length} kayıt</span></div><div className={styles.searchBox}><Search size={15} aria-hidden="true"/><input aria-label="Kayıtlarda ara" placeholder="Bu müşterinin kayıtlarında ara…" className={styles.searchInput} value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></div></div>
      <div className={styles.overflowX}><table className={styles.table}><thead><tr>{(tab==='requests'?['Talep','Konu','Tarih','Durum']:tab==='quotes'?['Teklif','Tarih','Tutar','Durum']:tab==='orders'?['Sipariş','Tarih','Durum','Fatura']:tab==='services'?['Rapor','Cihaz','Tarih','İşlem']:['Fatura no','Sipariş','Vade','Tutar','Ödeme durumu']).map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
        {rows.map(r=><tr key={r.ID} style={{cursor:tab==='invoices'?'default':'pointer'}} onClick={()=>{if(tab==='requests')setPreview({kind:'request',id:`db-${r.ID}`});else if(tab==='quotes')setPreview({kind:'quote',id:String(r.ID)});else if(tab==='orders')setPreview({kind:'order',id:String(r.ID)});else if(tab==='services')setPreview({kind:'service',id:String(r.ID),service:r});}}>
          {tab==='requests'&&<><td><button className={styles.textLink} onClick={()=>setPreview({kind:'request',id:`db-${r.ID}`})}>#{r.TalepNo}</button></td><td>{r.Kaynak||'—'}</td><td>{date(r.Tarih)}</td><td><span className={styles.badge}>{r.Durum}</span></td></>}
          {tab==='quotes'&&<><td><button className={styles.textLink} onClick={()=>setPreview({kind:'quote',id:String(r.ID)})}>#{r.TeklifNo}</button></td><td>{date(r.Tarih)}</td><td>{money(r.Toplam,r.ParaBirimi||'TRY')}</td><td>{r.GenelDurum}</td></>}
          {tab==='orders'&&<><td><button className={styles.textLink} onClick={()=>setPreview({kind:'order',id:String(r.ID)})}>{r.TalepNo}</button></td><td>{date(r.OlusturmaTarihi)}</td><td>{r.Durum}</td><td>{r.FaturaNo||'Henüz faturalanmadı'}</td></>}
          {tab==='services'&&<><td><button className={styles.textLink} onClick={()=>setPreview({kind:'service',id:String(r.ID),service:r})}>SR-{r.ID}</button></td><td>{r.Device}<small className={ui.small}>{r.SerialNo||'Seri no yok'}</small></td><td>{date(r.ReportDate)}<small className={ui.small}>{serviceDetails(r.DetailsJson).status}</small></td><td><details onClick={event=>event.stopPropagation()}><summary>{String(r.WorkDone).slice(0,70)}</summary><p className={ui.pre}>{r.WorkDone}</p><p>Kullanılan parçalar: {r.Parts||'—'}</p><p>Teknisyen: {r.Technician||'—'}</p></details></td></>}
          {tab==='invoices'&&<><td>{r.FaturaNo}</td><td><button className={styles.textLink} onClick={()=>setPreview({kind:'order',id:String(r.ID)})}>{r.TalepNo}</button></td><td>{date(r.Vade)}</td><td>{money(r.FaturaTutari)}</td><td><span className={`${styles.badge} ${r.OdemeDurumu==='Ödendi'?ui.paymentPaid:r.OdemeDurumu==='Kısmen Ödendi'?ui.paymentPartial:ui.paymentPending}`}>{r.OdemeDurumu || 'Ödeme Bekliyor'}</span></td></>}
        </tr>)}
        {!rows.length&&<tr><td colSpan={tab==='invoices'?5:4} className={ui.empty}>{query?'Aramanızla eşleşen kayıt yok.':'Bu müşteriye ait kayıt henüz bulunmuyor.'}</td></tr>}
      </tbody></table></div><ListPagination page={page} totalPages={Math.ceil(filtered.length/15)} total={filtered.length} onPageChange={setPage}/>
    </section>}
    {quoteOpen&&<QuoteComposer customer={c} onClose={()=>setQuoteOpen(false)} onCreated={id=>{setQuoteOpen(false);setPreview({kind:'quote',id});setTab('quotes');void load();}}/>}
    <RecordDialog onEditService={can['spektrotek.servis']?editService:undefined} key={preview?`${preview.kind}:${preview.id}`:'closed'} record={preview} onClose={()=>{setPreview(null);void load();}}/>
    {modal&&<dialog ref={dialog} className={`${styles.modal} ${ui.dialog} ${modal==='order'||modal==='service' ? ui.orderDialog : ''}`} aria-labelledby="dialog-title" onCancel={e=>{e.preventDefault();if(!saving)setModal(null);}}><div className={styles.modalHeader}><div><h2 id="dialog-title" className={styles.modalTitle}>{modal==='service'&&editingServiceId ? `Servis raporunu revize et · SR-${editingServiceId}` : labels[modal]}</h2><p className={styles.subtitle}>{c.name}</p></div><button aria-label="Kapat" className={styles.modalClose} disabled={saving} onClick={()=>setModal(null)}><X size={20}/></button></div>
      {formError&&<p role="alert" className={ui.error}>{formError}</p>}
      {modal==='invoice'?<>
        <label className={styles.formLabel} htmlFor="invoice-order">Faturalanacak sipariş</label><select id="invoice-order" className={styles.formSelect} value={form.orderId} onChange={e=>setForm({...form,orderId:e.target.value})}><option value="">Sipariş seçin</option>{data.orders.filter(r=>!r.FaturaNo).map(r=><option key={r.ID} value={r.ID}>{r.TalepNo}</option>)}</select>
        {!data.orders.some(r=>!r.FaturaNo)&&<p className={ui.empty}>Faturalanacak sipariş bulunmuyor. Önce sipariş oluşturun.</p>}
        {form.orderId&&<OrderInvoiceForm key={form.orderId} orderNo={data.orders.find(r=>String(r.ID)===form.orderId)?.TalepNo||''} company={c.name} series="Spektrotek" onCancel={()=>setModal(null)} onCreated={async invoice=>{
          const orderId=form.orderId;setModal(null);
          try {const res=await fetch(`/api/kys/talepler/${orderId}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({islem:'siparis-fatura',faturaId:invoice.ID})});if(!res.ok)throw new Error();setTab('invoices');await load();}
          catch {setError(`Fatura ${invoice.FaturaNo} kaydedildi; siparişe bağlanamadı. KYS sipariş ekranından mevcut faturayı eşleştirin.`);}
        }}/ >}
      </>:<form onSubmit={save} className={styles.formGrid2}>
        {modal==='profile'&&profile&&([['name','Firma adı'],['authorizedPerson','Yetkili kişi'],['email','E-posta'],['phone','Telefon'],['address','Adres'],['web','Web sitesi'],['taxOffice','Vergi dairesi'],['taxNumber','Vergi numarası'],['notes','Notlar']] as const).map(([key,label])=><div className={styles.formGroup} key={key}><label htmlFor={`profile-${key}`} className={styles.formLabel}>{label}</label><input id={`profile-${key}`} className={styles.formInput} type={key==='email'?'email':'text'} required={key==='name'} value={profile[key]||''} onChange={e=>setProfile({...profile,[key]:e.target.value})}/></div>)}
        {modal==='request'&&<>{field('subject','Talep konusu','text',true)}{textarea('description','Talep açıklaması')}</>}
        {modal==='quote'&&<div className={`${styles.formGroup} ${styles.fullSpan}`}><label htmlFor="quote-request" className={styles.formLabel}>İlgili talep</label><select id="quote-request" className={styles.formSelect} required value={form.requestId} onChange={e=>setForm({...form,requestId:e.target.value})}><option value="">Talep seçin</option>{data.requests.map(r=><option key={r.ID} value={`db-${r.ID}`}>#{r.TalepNo} · {r.Kaynak}</option>)}</select><p className={styles.subtitle}>Teklif oluşturulduktan sonra ürünleri ve fiyatları teklif ekranından düzenleyebilirsiniz.</p>{!data.requests.length&&<p>Önce bu müşteri için bir talep oluşturun.</p>}</div>}
        {modal==='order'&&<div className={styles.fullSpan}><KysRequestFields form={order} setForm={setOrder} series="Spektrotek" lockCompany/></div>}
        {modal==='service'&&<>
          <p className={`${styles.subtitle} ${styles.fullSpan}`}>Cihaz, servis tarihi ve yapılan işlemler zorunludur. Kaydettikten sonra raporu PDF olarak açabilir ve e-postayla gönderebilirsiniz.</p>
          {field('date','Servis tarihi','date',true)}
          <div className={styles.formGroup}><label className={styles.formLabel} htmlFor="serviceType">Servis türü</label><select id="serviceType" className={styles.formSelect} value={form.serviceType} onChange={e=>setForm({...form,serviceType:e.target.value})}>{serviceTypes.map(v=><option key={v}>{v}</option>)}</select></div>
          {field('device','Cihaz / model','text',true)}{field('serial','Seri numarası')}{field('technician','Teknisyen')}{field('contact','Müşteri yetkilisi')}{field('location','Servis yeri')}
          <div className={styles.formGroup}><label className={styles.formLabel} htmlFor="serviceStatus">İşlem sonucu</label><select id="serviceStatus" className={styles.formSelect} value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{serviceStatuses.map(v=><option key={v}>{v}</option>)}</select></div>
          {textarea('issue','Bildirilen arıza / servis talebi')}{textarea('workDone','Yapılan işlemler ve bulgular',true)}{textarea('parts','Kullanılan parçalar / sarflar')}{textarea('recommendations','Öneriler ve takip işlemleri')}{field('nextServiceDate','Sonraki servis tarihi','date')}
        </>}
        <div className={styles.formActions}><button type="button" className={styles.btn} disabled={saving} onClick={()=>setModal(null)}>İptal</button><button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={saving||(modal==='quote'&&!data.requests.length)}>{saving?'Kaydediliyor…':modal==='profile'||(modal==='service'&&editingServiceId)?'Değişiklikleri kaydet':modal==='service'?'Kaydet ve raporu aç':'Oluştur'}</button></div>
      </form>}
    </dialog>}
  </div>;
}
