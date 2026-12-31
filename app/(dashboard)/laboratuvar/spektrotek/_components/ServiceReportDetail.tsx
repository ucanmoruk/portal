'use client';
import { useCallback, useEffect, useState } from 'react';
import { FileDown, Mail } from 'lucide-react';
import { serviceDate, serviceDetails, type ServiceRecord } from '@/lib/spektrotek/serviceReport';
import styles from '../spektrotek.module.css';
import ui from './dialogs.module.css';
import type { SktCustomer } from '@/lib/spektrotek/types';

type MailRow={ID:number;Recipients:string;Subject:string;Status:string;CreatedAt:string};
export default function ServiceReportDetail({id,onEdit}:{id:string;onEdit?:(report:ServiceRecord)=>void}) {
  const [data,setData]=useState<{report:ServiceRecord;customer:SktCustomer;history:MailRow[]}|null>(null);
  const [error,setError]=useState(''),[mailOpen,setMailOpen]=useState(false),[sending,setSending]=useState(false),[notice,setNotice]=useState('');
  const [mail,setMail]=useState({to:'',cc:'',subject:`Servis raporu SR-${id}`,message:'Servis raporumuz ekte bilgilerinize sunulmuştur.',requestKey:''});
  const load=useCallback(async()=>{
    try{const res=await fetch(`/api/spektrotek/services/${id}`,{cache:'no-store'});const json=await res.json();if(!res.ok)throw new Error(json.error);setData(json);}
    catch(e){setError(e instanceof Error?e.message:'Rapor alınamadı.');}
  },[id]);
  useEffect(()=>{void load();},[load]);
  async function send(e:React.FormEvent){
    e.preventDefault();if(sending)return;setSending(true);setError('');setNotice('');
    const addresses=(value:string)=>value.split(/[;,\s]+/).map(s=>s.trim()).filter(Boolean);
    try{
      const res=await fetch(`/api/spektrotek/services/${id}/mail`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...mail,to:addresses(mail.to),cc:addresses(mail.cc)})});
      const result=await res.json();
      if(!res.ok){setMail(m=>({...m,requestKey:crypto.randomUUID()}));throw new Error(result.error||'Mail gönderilemedi.');}
      setNotice(result.status==='Gönderildi'?'Servis raporu PDF ekiyle gönderildi.':result.status==='Belirsiz'?'Gönderim sonucu belirsiz. Tekrar göndermeden önce posta kutusunu kontrol edin.':`Gönderim durumu: ${result.status}. Tekrar göndermeden önce geçmişi kontrol edin.`);
      setError('');setMailOpen(false);await load();
    }catch(e){setError(e instanceof Error?e.message:'Gönderim sonucu alınamadı. Tekrar göndermeden önce geçmişi kontrol edin.');await load();}
    finally{setSending(false);}
  }
  if(!data)return <div className={ui.section}>{error?<><p role="alert">{error}</p><button className={styles.btn} onClick={load}>Tekrar dene</button></>:'Rapor yükleniyor…'}</div>;
  const r=data.report,d=serviceDetails(r.DetailsJson);
  return <div className={ui.detailStack}>
    <div className={ui.contextBar}><div style={{display:'flex',alignItems:'center',gap:10}}><strong>SR-{r.ID}</strong><span className={styles.badge}>{d.status}</span></div><div className={styles.toolbarRight}>{onEdit&&<button type="button" className={styles.btn} disabled={sending} onClick={()=>onEdit(r)}>Revize et</button>}<a className={styles.btn} href={`/api/spektrotek/services/${id}/pdf`} target="_blank" rel="noopener noreferrer"><FileDown size={15}/> PDF aç / indir</a><button className={`${styles.btn} ${styles.btnPrimary}`} disabled={sending} onClick={()=>{setError('');setMailOpen(true);setMail(m=>({...m,to:data.customer.email||'',requestKey:crypto.randomUUID()}));}}><Mail size={15}/> Mail gönder</button></div></div>
    {error&&<p role="alert" style={{color:'var(--color-danger)'}}>{error}</p>}{notice&&<p role="status">{notice}</p>}
    <section className={ui.section}><div className={ui.sectionHeader}><h3>Servis bilgileri</h3><span>{d.serviceType}</span></div><dl className={ui.infoGrid}>{[['Müşteri',data.customer.name],['Rapor tarihi',serviceDate(r.ReportDate)],['Cihaz / model',r.Device],['Seri numarası',r.SerialNo],['Teknisyen',r.Technician],['Müşteri yetkilisi',d.contact],['Servis yeri',d.location],['Sonraki servis',d.nextServiceDate?serviceDate(d.nextServiceDate):'—']].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||'—'}</dd></div>)}</dl></section>
    {[['Bildirilen arıza / servis talebi',d.issue],['Yapılan işlemler ve bulgular',r.WorkDone],['Kullanılan parçalar / sarflar',r.Parts],['Öneriler ve takip işlemleri',d.recommendations]].map(([label,value])=><section className={ui.section} key={label}><div className={ui.sectionHeader}><h3>{label}</h3></div><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',padding:'16px 20px',margin:0,lineHeight:1.6}}>{value||'—'}</p></section>)}
    {mailOpen&&<section className={ui.section}><div className={ui.sectionHeader}><h3>Servis raporunu e-postayla gönder</h3><span>Ek: Spektrotek-Servis-SR-{id}.pdf</span></div><form className={styles.formGrid2} style={{padding:20}} onSubmit={send}><div className={styles.formGroup}><label className={styles.formLabel} htmlFor="service-mail-to">Alıcılar *</label><input id="service-mail-to" className={styles.formInput} required disabled={sending} value={mail.to} onChange={e=>setMail({...mail,to:e.target.value})} placeholder="adres@firma.com; diger@firma.com"/><small>Adresleri virgül veya noktalı virgülle ayırın.</small></div><div className={styles.formGroup}><label className={styles.formLabel} htmlFor="service-mail-cc">Bilgi (CC)</label><input id="service-mail-cc" className={styles.formInput} disabled={sending} value={mail.cc} onChange={e=>setMail({...mail,cc:e.target.value})}/></div><div className={`${styles.formGroup} ${styles.fullSpan}`}><label className={styles.formLabel} htmlFor="service-mail-subject">Konu *</label><input id="service-mail-subject" required maxLength={200} className={styles.formInput} disabled={sending} value={mail.subject} onChange={e=>setMail({...mail,subject:e.target.value})}/></div><div className={`${styles.formGroup} ${styles.fullSpan}`}><label className={styles.formLabel} htmlFor="service-mail-message">Mesaj</label><textarea id="service-mail-message" className={styles.formTextarea} maxLength={10000} disabled={sending} value={mail.message} onChange={e=>setMail({...mail,message:e.target.value})}/></div><div className={styles.formActions}><button type="button" className={styles.btn} disabled={sending} onClick={()=>setMailOpen(false)}>Vazgeç</button><button className={`${styles.btn} ${styles.btnPrimary}`} disabled={sending}>{sending?'Gönderiliyor…':'PDF ekini gönder'}</button></div></form></section>}
    <section className={ui.section}><div className={ui.sectionHeader}><h3>E-posta gönderim geçmişi</h3></div>{data.history.length?<div className={styles.overflowX}><table className={styles.table}><thead><tr><th>Tarih</th><th>Alıcılar</th><th>Konu</th><th>Durum</th></tr></thead><tbody>{data.history.map(row=><tr key={row.ID}><td>{serviceDate(row.CreatedAt)}</td><td>{(()=>{try{const p=JSON.parse(row.Recipients);return [...p.to,...p.cc].join(', ');}catch{return row.Recipients;}})()}</td><td>{row.Subject}</td><td>{row.Status}</td></tr>)}</tbody></table></div>:<p style={{padding:20,margin:0}}>Henüz e-posta gönderilmedi.</p>}</section>
  </div>;
}
