"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */

import Link from "next/link";
import { formatQuantity } from "@/lib/formatQuantity";
import { Pencil, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import styles from "@/app/styles/table.module.css";
import kys from "../../kys.module.css";
import embeddedUi from "./embedded-detail.module.css";
import { canReturnKysRequest, REQUEST_TRANSITIONS } from "@/lib/kysRequestRules";
import SupplierApprovalDialog, { type SupplierMailSelection } from "../SupplierApprovalDialog";
import TalepEditModal from "../TalepEditModal";
import OrderPurchaseMatch, { type PurchaseMatch } from "../OrderPurchaseMatch";

type Birim = { id: number; ad: string };
type SupplierMail = { ID:string;TedarikciAd:string;Alicilar:string;CcAlicilar?:string|null;Durum:string;Hata:string|null;CreatedAt:string;SentAt:string|null;AktifOnay:number;ZamanAsimi?:number;Asama?:string;BaslamaTarihi?:string|null };
type Detail = { satinAlma?: PurchaseMatch | null; stokBirimMiktarlari?: Array<{ stokId: number; birimId: number; miktar: number }>; tedarikciMailleri?:SupplierMail[]; talep: any; kalemler: any[]; kabuller: any[]; belgeler?: any[]; satinAlmaYetkisi?: boolean };
const today = () => new Date().toISOString().slice(0, 10);

function dateFmt(value?: string | null) {
  if (!value) return "-";
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(value).slice(0, 10);
}

export default function TalepDetayClient({ id, embedded = false }: { id: number; embedded?: boolean }) {
  const [approvalOpen,setApprovalOpen]=useState(false);
  const [mailNotice,setMailNotice]=useState("");
  const [completingAll, setCompletingAll] = useState(false);
  const [shipment, setShipment] = useState({ kabulTarihi: today(), hedefBirimId: "", genelDegerlendirme: "" });
  const [editing, setEditing] = useState(false);
  const [editingNumber, setEditingNumber] = useState(false);
  const [requestNumber, setRequestNumber] = useState("");
  const [numberError, setNumberError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [correcting,setCorrecting]=useState<any|null>(null);
  const [belge,setBelge]=useState<File|null>(null);
  const [duzeltmeAciklamasi,setDuzeltmeAciklamasi]=useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [birimler, setBirimler] = useState<Birim[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [acceptItem, setAcceptItem] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    gelenMiktar: "",
    hedefBirimId: "",
    marka: "",
    lot: "",
    skt: "",
    kabulTarihi: today(),
    istenilenMiktardaGeldi: true,
    markaOzellikUygun: true,
    sktUygun: true,
    sertifikaGerekli: false,
    genelDegerlendirme: "",
  });

  const fetchDetail = useCallback(async (silent=false) => {
    if(!silent){setLoading(true);setError("");}
    try {
      const res = await fetch(`/api/kys/talepler/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Talep detayı alınamadı.");
      setDetail(json);
    } catch (e: any) {
      if(!silent)setError(e.message);
    } finally {
      if(!silent)setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchDetail(); }, [fetchDetail]);
  useEffect(() => {
    fetch("/api/kys/birimler").then(r => r.json()).then(j => setBirimler(j.data || [])).catch(() => {});
  }, []);

  useEffect(()=>{
    if(!detail?.tedarikciMailleri?.some(mail=>mail.Durum==="Gönderiliyor"&&!Number(mail.ZamanAsimi)))return;
    const timer=setInterval(()=>void fetchDetail(true),10000);
    return()=>clearInterval(timer);
  },[detail?.tedarikciMailleri,fetchDetail]);

  async function setStatus(durum: string, tedarikciIds?:number[]):Promise<boolean> {
    if(saving)return false;
    if (durum === "Onay Bekliyor" && isOrder && detail?.kabuller.length &&
        !confirm("Sipariş düzenlemeye açılacak. Mevcut teslim kayıtları silinecek ve stok çıkışları geri eklenecek. Düzenlemeden sonra siparişi yeniden onaylayıp teslimi kaydetmeniz gerekir. Devam edilsin mi?")) return false;
    setSaving(true);
    setError("");
    try { const res = await fetch(`/api/kys/talepler/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durum,tedarikciIds }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Durum güncellenemedi.");
    setMailNotice(json.mailWarning || (json.mail ? `${json.mail.gonderildi} tedarikçiye mail gönderildi${json.mail.hata||json.mail.belirsiz ? "; gönderilemeyen kayıtlar için aşağıdaki durumu kontrol edin." : "."}` : ""));
    await fetchDetail();return true;
    }catch(e:any){setError(e.message||"Durum güncellenemedi.");return false;}finally{setSaving(false);}
  }

  async function sendSupplierMail(selection:SupplierMailSelection):Promise<boolean>{
    if(saving)return false;setSaving(true);setError("");
    try{
      const response=await fetch(`/api/kys/talepler/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({islem:"tedarikci-mail-gonder",...selection})});
      const json=await response.json();if(!response.ok)throw new Error(json.error||"Mail gönderilemedi.");
      setMailNotice(`${json.mail.gonderildi} tedarikçiye mail gönderildi${json.mail.hata||json.mail.belirsiz?"; gönderim durumunu kontrol edin.":". Talep işleme alındı."}`);await fetchDetail();return true;
    }catch(e){setError(e instanceof Error?e.message:"Mail gönderilemedi.");return false;}finally{setSaving(false);}
  }

  async function retrySupplierMail(){
    if(saving)return;setSaving(true);setError("");
    try{
      const response=await fetch(`/api/kys/talepler/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({islem:"tedarikci-mail-tekrar"})});
      const json=await response.json();if(!response.ok)throw new Error(json.error||"Gönderim tamamlanamadı.");
      setMailNotice(`${json.mail.gonderildi} mail gönderildi. Gönderim durumları güncellendi.`);await fetchDetail();
    }catch(e){setError(e instanceof Error?e.message:"Gönderim tamamlanamadı.");}finally{setSaving(false);}
  }

  function openAccept(item: any) {
    void fetchDetail(true);
    setCorrecting(null);setBelge(null);setDuzeltmeAciklamasi("");
    setAcceptItem(item);
    setForm({
      gelenMiktar: String(Math.max(Number(item.miktar || 0) - Number(item.kabulMiktari || 0), 0) || item.miktar || ""),
      hedefBirimId: "",
      marka: item.marka || "",
      lot: "",
      skt: "",
      kabulTarihi: today(),
      istenilenMiktardaGeldi: true,
      markaOzellikUygun: true,
      sktUygun: true,
      sertifikaGerekli: false,
      genelDegerlendirme: "",
    });
    setFormError("");
  }

  async function saveNumber() {
    if (saving) return;
    setSaving(true); setNumberError("");
    try {
      const res = await fetch(`/api/kys/talepler/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ islem: "numara-duzenle", talepNo: requestNumber }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Numara güncellenemedi.");
      await fetchDetail(); setEditingNumber(false);
    } catch (e) { setNumberError(e instanceof Error ? e.message : "Numara güncellenemedi."); }
    finally { setSaving(false); }
  }

  async function exportExcel() {
    if (exporting || !detail) return;
    setExporting(true); setError("");
    try {
      const res = await fetch(`/api/kys/talepler/${id}/excel`);
      if (!res.ok) { const json = await res.json(); throw new Error(json.error || "Excel indirilemedi."); }
      const url = URL.createObjectURL(await res.blob());
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `Talep-${detail.talep.talepNo.replace(/[\\/:*?"<>|]/g, "-")}.xlsx`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(e instanceof Error ? e.message : "Excel indirilemedi."); }
    finally { setExporting(false); }
  }

  function openCorrect(k:any){
    const item=detail?.kalemler.find(i=>i.id===k.kalemId);if(!item)return;
    openAccept(item);setCorrecting(k);
    setForm(f=>({...f,gelenMiktar:String(k.gelenMiktar),hedefBirimId:k.hedefBirimId?String(k.hedefBirimId):"",marka:k.marka||"",lot:k.lot||"",skt:k.skt||"",kabulTarihi:k.kabulTarihi||today(),
      istenilenMiktardaGeldi:k.istenilenMiktardaGeldi,markaOzellikUygun:k.markaOzellikUygun,sktUygun:k.sktUygun,sertifikaGerekli:k.sertifikaGerekli,genelDegerlendirme:k.genelDegerlendirme||""}));
  }
  async function deleteAcceptance(k: any) {
    if (saving || !confirm(["Spektrotek", "Root"].includes(detail?.talep.seri || "") && detail?.talep.talepTuru === "Sipariş" ? "Sipariş kabulü silinecek, teslim edilen miktar stoğa geri eklenecek. Devam edilsin mi?" : "Bu kabul ve bağlı satın alma kaydı silinecek, gelen miktar stoktan geri alınacak. Devam edilsin mi?")) return;
    setSaving(true); setError("");
    try {
      const res = await fetch(`/api/kys/talepler/${id}/kabul`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kabulId: k.id }) });
      const json = await res.json(); if (!res.ok) throw new Error(json.error || "Kabul silinemedi.");
      await fetchDetail();
    } catch (e) { setError(e instanceof Error ? e.message : "Kabul silinemedi."); }
    finally { setSaving(false); }
  }

  async function accept() {
    if (!acceptItem || saving) return;
    setSaving(true);
    setFormError("");
    try {
      const payload={ ...form, kalemId: acceptItem.id, kabulId:correcting?.id, duzeltmeAciklamasi, hedefBirimId: form.hedefBirimId ? Number(form.hedefBirimId) : null };
      const body=new FormData();body.append("payload",JSON.stringify(payload));if(belge)body.append("belge",belge);
      const res = await fetch(`/api/kys/talepler/${id}/kabul`, {
        method: correcting ? "PATCH" : "POST",
        body,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Kabul kaydedilemedi.");
      setAcceptItem(null);
      fetchDetail();
    } catch (e: any) {
      setFormError(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function completeOrder() {
    if (saving) return;
    setSaving(true); setFormError("");
    try {
      const res = await fetch(`/api/kys/talepler/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...shipment, islem: "siparis-tamamla" }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Sipariş tamamlanamadı.");
      setCompletingAll(false); await fetchDetail();
    } catch (err) { setFormError(err instanceof Error ? err.message : "Sipariş tamamlanamadı."); }
    finally { setSaving(false); }
  }

  const isOrder = ["Spektrotek", "Root"].includes(detail?.talep.seri || "") && detail?.talep.talepTuru === "Sipariş";
  function stockUnitLabel(unit: Birim, items: any[]) {
    if (!isOrder || !detail?.stokBirimMiktarlari) return unit.ad;
    const stocks = [...new Map(items.map(item => [item.stokId || `item-${item.id}`, item])).values()];
    const quantities = stocks.map(item => {
      const amount = detail.stokBirimMiktarlari!.find(balance => balance.stokId === Number(item.stokId) && balance.birimId === unit.id)?.miktar ?? 0;
      const quantity = amount.toLocaleString("tr-TR", { maximumFractionDigits: 6 });
      return stocks.length === 1 ? quantity : `${item.kod || item.stokKod || item.malzemeAdi}: ${quantity} ${item.birim || ""}`;
    });
    return quantities.length ? `${unit.ad} (${quantities.join("; ")})` : unit.ad;
  }
  if (loading && !detail) return <div className={styles.tableCard}><div className={styles.empty}>Yükleniyor...</div></div>;
  if (error && !detail) return <div className={styles.errorBanner}>{error}</div>;
  if (!detail) return null;
  const activeMails=detail.tedarikciMailleri?.filter(mail=>Number(mail.AktifOnay))||[];
  const sendingInProgress=activeMails.some(mail=>mail.Durum==="Gönderiliyor"&&!Number(mail.ZamanAsimi));

  const content = (
    <>
      {error && <div className={styles.errorBanner}>{error}</div>}
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          {!embedded && <Link href={isOrder ? "/laboratuvar/kys/siparis-listesi" : "/laboratuvar/kys/talep-listesi"} className={styles.cancelBtn}>{isOrder ? "← Sipariş listesi" : "← Talep listesi"}</Link>}
          <span className={kys.pill}>{detail.talep.talepNo}</span>
          <span className={kys.pill}>{detail.talep.durum}</span>
        </div>
        <div className={styles.toolbarRight}>
          {isOrder && ["İşleme Alındı", "Kısmi Kabul"].includes(detail.talep.durum) && <button type="button" className={styles.addBtn} disabled={saving} onClick={() => { setFormError(""); setShipment({ kabulTarihi: today(), hedefBirimId: "", genelDegerlendirme: "" }); setCompletingAll(true); void fetchDetail(true); }}>Tüm siparişi tamamla</button>}
          <button type="button" className={styles.cancelBtn} disabled={exporting || loading} onClick={exportExcel}>{exporting ? "Hazırlanıyor…" : "Excel’e aktar"}</button>
          {["Spektrotek", "Root"].includes(detail.talep.seri) && <button type="button" disabled={saving} className={styles.cancelBtn} onClick={() => {setRequestNumber(detail.talep.talepNo);setNumberError("");setEditingNumber(true);}}>Talep no düzenle</button>}
          {detail.talep.durum === "Onay Bekliyor" && !detail.talep.onayTarihi && <button type="button" disabled={saving || loading || editing} className={styles.addBtn} onClick={() => setEditing(true)}><Pencil size={15} aria-hidden="true" /> Talebi düzenle</button>}
          <Link className={styles.cancelBtn} href={`/kys-talep-yazdir/${id}`} target="_blank">Yazdır</Link>
          {REQUEST_TRANSITIONS[detail.talep.durum]?.includes("Onaylandı")&&<button disabled={saving} className={styles.cancelBtn} style={{background:"#e7f7ed",color:"#16713b",borderColor:"#a0d6b4"}} onClick={() => void setStatus("Onaylandı")}>Onayla</button>}
          {!isOrder && ["Onaylandı","İşleme Alındı","Kısmi Kabul","Tamamlandı"].includes(detail.talep.durum) && <button type="button" disabled={saving} className={styles.addBtn} onClick={()=>setApprovalOpen(true)}>Mail gönder</button>}
          {REQUEST_TRANSITIONS[detail.talep.durum]?.includes("İşleme Alındı")&&<button disabled={saving} className={styles.cancelBtn} style={{background:"#e8f0ff",color:"#235ac0",borderColor:"#a7c1ee"}} onClick={() => setStatus("İşleme Alındı")}>İşleme al</button>}
          {REQUEST_TRANSITIONS[detail.talep.durum]?.includes("İptal")&&<button disabled={saving} className={styles.cancelBtn} style={{background:"#fff0ee",color:"#b42318",borderColor:"#efb2ab"}} onClick={() => setStatus("İptal")}>İptal</button>}
          {canReturnKysRequest(detail.talep.durum, isOrder)&&<button type="button" disabled={saving} className={styles.cancelBtn} onClick={() => setStatus("Onay Bekliyor")}>{isOrder ? "Düzenlemek için geri al" : "Geri Gönder"}</button>}
        </div>
      </div>

      {mailNotice&&<p role="status" className={kys.muted}>{mailNotice}</p>}
      {isOrder && detail.satinAlmaYetkisi && <OrderPurchaseMatch key={`${id}-${detail.satinAlma?.id ?? "none"}`} orderId={id} series={detail.talep.seri} purchase={detail.satinAlma ?? null} onSaved={() => fetchDetail(true)} />}
      <div className={styles.tableCard} style={{ padding: 16 }}>
        {embedded && <h3 className={embeddedUi.sectionTitle}>Sipariş bilgileri</h3>}
        <div className={kys.detailGrid}>
          <div className={kys.detailItem}><div className={kys.detailLabel}>{["Spektrotek", "Root"].includes(detail.talep.seri) ? "Firma adı" : "Talep türü"}</div><div className={kys.detailValue}>{["Spektrotek", "Root"].includes(detail.talep.seri) ? detail.talep.firmaAdi : detail.talep.talepTuru}</div></div>
          <div className={kys.detailItem}><div className={kys.detailLabel}>Oluşturan</div><div className={kys.detailValue}>{detail.talep.olusturanAd || "-"}</div></div>
          <div className={kys.detailItem}><div className={kys.detailLabel}>Tarih</div><div className={kys.detailValue}>{dateFmt(detail.talep.olusturmaTarihi)}</div></div>
          <div className={kys.detailItem}><div className={kys.detailLabel}>Not</div><div className={kys.detailValue}>{detail.talep.notlar || "-"}</div></div>
        </div>
        {detail.talep.teknikSartname && (
          <div className={kys.detailItem} style={{ marginTop: 12 }}>
            <div className={kys.detailLabel}>Teknik şartname</div>
            <div className={kys.detailValue} style={{ whiteSpace: "pre-wrap" }}>{detail.talep.teknikSartname}</div>
          </div>
        )}
      </div>

      <div className={styles.tableCard}>
        {embedded && <h3 className={embeddedUi.tableTitle}>Sipariş kalemleri</h3>}
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            {embedded && <colgroup>{[15,28,9,9,8,8,10,13].map((width,index) => <col key={index} style={{width:`${width}%`}}/>)}</colgroup>}
            <thead><tr><th>Kod</th><th>Malzeme</th><th>Miktar</th><th>{isOrder ? "Gönderilen" : "Kabul"}</th><th>Marka</th><th>Not</th><th>Durum</th><th></th></tr></thead>
            <tbody>
              {detail.kalemler.map(item => (
                <tr key={item.id}>
                  <td className={styles.tdMono}>{item.kod || item.stokKod || "-"}</td>
                  <td className={styles.tdName}>{item.malzemeAdi}</td>
                  <td>{formatQuantity(item.miktar)} {item.birim}</td>
                  <td>{formatQuantity(item.kabulMiktari)} {item.birim}</td>
                  <td>{item.marka || "-"}</td>
                  <td className={styles.tdAdres}>{item.kullaniciNotu || item.ozellik || "-"}</td>
                  <td><span className={kys.pill}>{item.durum}</span></td>
                  <td>{["İşleme Alındı","Kısmi Kabul"].includes(detail.talep.durum)&&item.durum!=="Tamamlandı"&&<button type="button" className={styles.addBtn} onClick={() => openAccept(item)}>{["Spektrotek", "Root"].includes(detail.talep.seri) && detail.talep.talepTuru === "Sipariş" ? "Siparişi tamamla" : "Kabul et"}</button>}{item.durum==="Tamamlandı"&&<span className={kys.muted}>{["Spektrotek", "Root"].includes(detail.talep.seri) && detail.talep.talepTuru === "Sipariş" ? "Sipariş tamamlandı" : "Kabul tamamlandı"}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.tableCard}>
        {embedded && <h3 className={embeddedUi.tableTitle}>Teslimat geçmişi</h3>}
        <div className={styles.tableWrapper}>
          <table className={`${styles.table} ${kys.acceptanceTable}`}>
            {embedded && <colgroup>{(detail.satinAlmaYetkisi ? [11,28,12,13,12,12,12] : [13,31,14,14,14,14]).map((width,index) => <col key={index} style={{width:`${width}%`}}/>)}</colgroup>}
            <thead><tr><th>{isOrder ? "Gönderim tarihi" : "Kabul tarihi"}</th><th>Kalem</th><th>{isOrder ? "Gönderilen miktar" : "Gelen miktar"}</th>{detail.satinAlmaYetkisi && <th>Tedarikçi</th>}<th>Değerlendiren</th><th>Genel değerlendirme</th><th>Belge / Düzeltme</th></tr></thead>
            <tbody>
              {detail.kabuller.length === 0 ? <tr><td colSpan={detail.satinAlmaYetkisi ? 7 : 6}><div className={styles.empty}>Kabul kaydı yok.</div></td></tr> : detail.kabuller.map(k => {
                const item = detail.kalemler.find(i => i.id === k.kalemId);
                return <tr key={k.id}><td>{dateFmt(k.kabulTarihi)}</td><td>{item?.malzemeAdi || k.kalemId}</td><td>{formatQuantity(k.gelenMiktar)} {item?.birim}</td>{detail.satinAlmaYetkisi && <td>{k.tedarikci || "-"}</td>}<td>{k.degerlendirenAd || "-"}</td><td>{k.genelDegerlendirme || "-"}</td><td>{detail.belgeler?.filter(b=>Number(b.KabulID)===k.id).map(b=><a key={b.ID} href={`/api/kys/talepler/${id}/belgeler/${b.ID}`} target="_blank" rel="noopener noreferrer" style={{display:"block"}}>{b.DosyaAdi}</a>)}<div className={styles.actionBtns}><button className={`${styles.editBtn} ${kys.iconButton}`} title="Düzelt" aria-label={`${item?.malzemeAdi || k.kalemId} kabulünü düzelt`} onClick={()=>openCorrect(k)}><Pencil size={16} aria-hidden="true" /></button><button disabled={saving} className={`${styles.deleteBtn} ${kys.iconButton}`} title="Kabulü sil" aria-label={`${item?.malzemeAdi || k.kalemId} kabulünü sil`} onClick={() => deleteAcceptance(k)}><Trash2 size={15} aria-hidden="true" /></button></div></td></tr>;
              })}
            </tbody>
          </table>
        </div>
      </div>

      {Boolean(detail.tedarikciMailleri?.length)&&<section className={kys.mailAudit} aria-label="Tedarikçi mail gönderimleri">
        <h2>Tedarikçi mail gönderimleri</h2>
        <p className={kys.mailEnvelope}>Gönderen: purchasing@uniquealphabet.com · To ve CC alıcıları her gönderim kaydında ayrı gösterilir.</p>
        <div className={styles.tableWrapper}><table className={styles.table}><thead><tr><th>Tedarikçi / Alıcılar</th><th>Durum</th><th>Gönderim tarihi</th><th>Açıklama</th></tr></thead><tbody>{detail.tedarikciMailleri!.map(mail=><tr key={mail.ID}><td><strong>{mail.TedarikciAd}</strong><small className={kys.mailRecipients}>{"To: " + JSON.parse(mail.Alicilar).join("; ")}</small><small className={kys.mailRecipients}>{mail.CcAlicilar != null ? "CC: " + (JSON.parse(mail.CcAlicilar).join("; ") || "Yok") : mail.Durum === "Gönderildi" ? "CC: oguzhan@uniquealphabet.com; selin@uniquealphabet.com (eski sabit kopya)" : "CC: Yok"}</small></td><td>{mail.Durum==="Gönderiliyor"&&Number(mail.ZamanAsimi)?"Sonuç alınamadı":mail.Durum}{!Number(mail.AktifOnay)&&<small className={kys.mailRecipients}>Önceki gönderim</small>}</td><td>{mail.SentAt?new Date(mail.SentAt).toLocaleString("tr-TR"):"-"}</td><td>{mail.Hata||(mail.Durum==="Gönderiliyor"?(Number(mail.ZamanAsimi)?"10 dakika içinde sonuç alınamadı. Mail ulaşmış olabilir; yeniden göndermeden önce alıcıyı kontrol edin.":`${mail.Asama||"Gönderim hazırlanıyor"}. Durum otomatik güncellenir.`):"-")}</td></tr>)}</tbody></table></div>
        {detail.tedarikciMailleri!.some(mail=>Number(mail.AktifOnay)&&["Hata","Bekliyor"].includes(mail.Durum))&&<button type="button" disabled={saving} className={styles.cancelBtn} onClick={()=>void retrySupplierMail()}>Gönderilemeyen mailleri tekrar dene</button>}
      </section>}

      {editing && <TalepEditModal id={id} onClose={() => setEditing(false)} onSaved={fetchDetail} initial={{
        seri: detail.talep.seri, firmaAdi: detail.talep.firmaAdi, talepTuru: detail.talep.talepTuru, notlar: detail.talep.notlar || "", teknikSartname: detail.talep.teknikSartname || "",
        kalemler: detail.kalemler.map(item => ({ stokId: item.stokId ? String(item.stokId) : "", kod: item.kod || "", malzemeAdi: item.malzemeAdi, miktar: String(item.miktar), birim: item.birim || "Adet", ozellik: item.ozellik || "", marka: item.marka || "", kullaniciNotu: item.kullaniciNotu || "" })),
      }} />}
      {editingNumber && <div className={styles.modalOverlay}><div className={styles.modal} style={{maxWidth:460}} role="dialog" aria-modal="true" aria-labelledby="request-number-title">
        <div className={styles.modalHeader}><h2 id="request-number-title">Talep numarasını düzenle</h2><button className={styles.modalClose} aria-label="Kapat" disabled={saving} onClick={()=>setEditingNumber(false)}>×</button></div>
        <div className={styles.modalBody}>{numberError && <div role="alert" className={styles.formError}>{numberError}</div>}<div className={styles.formGroup}><label htmlFor="request-number">Talep numarası</label><input id="request-number" maxLength={40} value={requestNumber} onChange={e=>setRequestNumber(e.target.value)} /></div></div>
        <div className={styles.modalFooter}><button disabled={saving} className={styles.cancelBtn} onClick={()=>setEditingNumber(false)}>Vazgeç</button><button disabled={saving || !requestNumber.trim()} className={styles.saveBtn} onClick={saveNumber}>{saving ? "Kaydediliyor…" : "Kaydet"}</button></div>
      </div></div>}
      {completingAll && <div className={styles.modalOverlay}><div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="complete-order-title">
        <div className={styles.modalHeader}><h2 id="complete-order-title">Tüm siparişi tamamla</h2><button className={styles.modalClose} aria-label="Kapat" disabled={saving} onClick={() => setCompletingAll(false)}>×</button></div>
        <div className={styles.modalBody}>
          {formError && <div role="alert" className={styles.formError}>{formError}</div>}
          <p>Siparişte kalan tüm miktarlar seçilen depodan düşülerek gönderim kaydı oluşturulur.</p>
          <div className={styles.formGroup}><label htmlFor="shipment-date">Gönderim tarihi</label><input id="shipment-date" type="date" required value={shipment.kabulTarihi} onChange={e => setShipment(f => ({ ...f, kabulTarihi: e.target.value }))} /></div>
          <div className={styles.formGroup}><label htmlFor="shipment-unit">Stoktan düşülecek depo/birim</label><select id="shipment-unit" value={shipment.hedefBirimId} onChange={e => setShipment(f => ({ ...f, hedefBirimId: e.target.value }))}><option value="">Seçiniz</option>{birimler.map(b => <option key={b.id} value={b.id}>{stockUnitLabel(b, detail.kalemler.filter(item => Number(item.miktar) > Number(item.kabulMiktari)))}</option>)}</select></div>
          <div className={styles.formGroup}><label htmlFor="shipment-note">Gönderim notu</label><textarea id="shipment-note" value={shipment.genelDegerlendirme} onChange={e => setShipment(f => ({ ...f, genelDegerlendirme: e.target.value }))} /></div>
        </div><div className={styles.modalFooter}><button disabled={saving} className={styles.cancelBtn} onClick={() => setCompletingAll(false)}>Vazgeç</button><button disabled={saving || !shipment.kabulTarihi || !shipment.hedefBirimId} className={styles.saveBtn} onClick={completeOrder}>{saving ? "Kaydediliyor…" : "Tüm siparişi tamamla"}</button></div>
      </div></div>}
      {acceptItem && (
        <div className={styles.modalOverlay}>
          <div className={styles.modal} style={{ maxWidth: 820 }}>
            <div className={styles.modalHeader}><h2>{["Spektrotek", "Root"].includes(detail.talep.seri) && detail.talep.talepTuru === "Sipariş" ? (correcting ? "Sipariş düzeltme" : "Siparişi tamamla") : (correcting ? "Kabul düzeltme" : "Talep kabul")} - {acceptItem.malzemeAdi}</h2><button disabled={saving} className={styles.modalClose} onClick={() => setAcceptItem(null)}>×</button></div>
            <div className={styles.modalBody}>
              {formError && <div className={styles.formError}>{formError}</div>}
              <div className={styles.formGrid3}>
                <div className={kys.quantityWithUnit}><div className={styles.formGroup}><label htmlFor="accept-quantity">{["Spektrotek", "Root"].includes(detail.talep.seri) && detail.talep.talepTuru === "Sipariş" ? "Teslim edilen miktar" : "Gelen miktar"}</label><input id="accept-quantity" inputMode="decimal" value={form.gelenMiktar} onChange={e => setForm(f => ({ ...f, gelenMiktar: e.target.value,toplamTutar:"" }))} /></div><div className={styles.formGroup}><label htmlFor="accept-unit">Birim</label><input id="accept-unit" readOnly value={acceptItem.birim || "Adet"} aria-label="Stok kartı birimi (sabit)" /></div></div>
                <div className={styles.formGroup}><label>{isOrder ? "Gönderim tarihi" : "Kabul tarihi"}</label><input type="date" value={form.kabulTarihi} onChange={e => setForm(f => ({ ...f, kabulTarihi: e.target.value }))} /></div>
                <div className={styles.formGroup}><label>{["Spektrotek", "Root"].includes(detail.talep.seri) && detail.talep.talepTuru === "Sipariş" ? "Stoktan düşülecek depo/birim" : "Depoya/Birime işle"}</label><select value={form.hedefBirimId} onChange={e => setForm(f => ({ ...f, hedefBirimId: e.target.value }))}><option value="">Seçiniz</option>{birimler.map(b => <option key={b.id} value={b.id}>{stockUnitLabel(b, [acceptItem])}</option>)}</select></div>
                <div className={styles.formGroup}><label>Marka</label><input value={form.marka} onChange={e => setForm(f => ({ ...f, marka: e.target.value }))} /></div>
                <div className={styles.formGroup}><label>Lot</label><input value={form.lot} onChange={e => setForm(f => ({ ...f, lot: e.target.value }))} /></div>
                <div className={styles.formGroup}><label>SKT</label><input type="date" value={form.skt} onChange={e => setForm(f => ({ ...f, skt: e.target.value }))} /></div>
                {!isOrder && [
                  ["İstenilen miktarda geldi mi?", "istenilenMiktardaGeldi"],
                  ["İstenilen marka ve özelliklerde geldi mi?", "markaOzellikUygun"],
                  ["Son kullanım tarihi uygun mu?", "sktUygun"],
                  ["Sertifika gerektiriyor mu?", "sertifikaGerekli"],
                ].map(([label, key]) => (
                  <label key={key} className={kys.pill}>
                    <input type="checkbox" checked={(form as any)[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.checked }))} />
                    {label}
                  </label>
                ))}
                <div className={`${styles.formGroup} ${styles.colSpan3}`}><label>Genel değerlendirme</label><textarea rows={3} value={form.genelDegerlendirme} onChange={e => setForm(f => ({ ...f, genelDegerlendirme: e.target.value }))} /></div>
                <div className={`${styles.formGroup} ${styles.colSpan3}`}><label>Belge yükle (isteğe bağlı, en fazla 10 MB)</label><input className={kys.fileInput} aria-label="Kabul belgesi seç" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg" onChange={e=>setBelge(e.target.files?.[0]||null)}/></div>
                {correcting&&<div className={`${styles.formGroup} ${styles.colSpan3}`}><label>Düzeltme açıklaması *</label><textarea required value={duzeltmeAciklamasi} onChange={e=>setDuzeltmeAciklamasi(e.target.value)}/><small className={kys.formHint}>Stok miktarına yalnızca eski ve yeni miktar arasındaki fark yansıtılır.</small></div>}
              </div>
            </div>
            <div className={styles.modalFooter}><button disabled={saving} className={styles.cancelBtn} onClick={() => setAcceptItem(null)}>Vazgeç</button><button className={styles.saveBtn} disabled={saving||(!!correcting&&!duzeltmeAciklamasi.trim())} onClick={accept}>{saving ? "Kaydediliyor..." : correcting?"Düzeltmeyi kaydet":isOrder?"Gönderimi kaydet":"Kabulü kaydet"}</button></div>
          </div>
        </div>
      )}
      {approvalOpen && <SupplierApprovalDialog requestNo={detail.talep.talepNo} onClose={()=>setApprovalOpen(false)} onSend={sendSupplierMail} hasPrevious={Boolean(detail.tedarikciMailleri?.length)} sendingInProgress={sendingInProgress}/>}
    </>
  );
  return embedded ? <div className={embeddedUi.embedded}>{content}</div> : content;
}
