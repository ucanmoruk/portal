"use client";

import type { ReactNode } from "react";
import { miktarOku, miktarYaz as yaz } from "@/lib/miktar";
import type { Eslesme, EtiketBilgisi } from "@/lib/urunEtiket";
import styles from "./urunEkleAi.module.css";

export type Form = {
  miktar: string; birim: string; kod: string; ad: string; orijinalAd: string; marka: string; kategori: string; kaynak: string; barkod: string;
  depoYeri: string; lot: string; skt: string; seriNo: string; casNo: string; kisaAciklama: string; teknikBilgi: string;
};

export const formaCevir = (e: EtiketBilgisi | null, kaynak: string): Form => ({
  miktar: "1", birim: e?.birim ?? "Adet", kod: e?.kod ?? "", ad: e?.ad ?? "", orijinalAd: e?.orijinalAd ?? "", marka: e?.marka ?? "", kategori: e?.kategori ?? "",
  kaynak, barkod: e?.barkod ?? "", depoYeri: "", lot: e?.lot ?? "", skt: e?.skt ?? "", seriNo: e?.seriNo ?? "", casNo: e?.casNo ?? "",
  kisaAciklama: e?.kisaAciklama ?? "", teknikBilgi: e?.teknikBilgi ?? "",
});

/** `secim`: kayıtlı ürünün kimliği, "yeni" ya da henüz seçilmediyse null. */
export default function UrunKayitFormu({ form, setForm, eslesmeler, secim, setSecim, kaynaklar, kategoriler, etiketBarkodu, disabled }: {
  form: Form; setForm: (form: Form) => void; eslesmeler: Eslesme[]; secim: number | "yeni" | null; setSecim: (secim: number | "yeni") => void;
  kaynaklar: string[]; kategoriler: string[]; etiketBarkodu: string; disabled: boolean;
}) {
  const mevcut = eslesmeler.find(e => e.id === secim), kesin = eslesmeler.some(e => e.kesin), miktar = miktarOku(form.miktar);
  const alan = (anahtar: keyof Form, etiket: string, sinir: number, ek: { zorunlu?: boolean; genis?: boolean; tip?: string; liste?: string; not?: ReactNode } = {}) =>
    <label className={ek.genis ? styles.genis : undefined}>
      <span>{etiket}{ek.zorunlu && <b aria-hidden="true"> *</b>}</span>
      <input type={ek.tip ?? "text"} required={ek.zorunlu} maxLength={ek.tip ? undefined : sinir} list={ek.liste} value={form[anahtar]} onChange={e => setForm({ ...form, [anahtar]: e.target.value })} />
      {ek.not && <small>{ek.not}</small>}
    </label>;
  const adimla = (yon: number) => setForm({ ...form, miktar: yaz(Math.max(secim === "yeni" ? 0 : 1, (Number.isNaN(miktar) ? 0 : miktar) + yon)) });

  return <fieldset className={styles.form} disabled={disabled}>
    {eslesmeler.length > 0 && <div className={styles.secenekler} role="radiogroup" aria-label="Kayıt şekli">
      <p>{kesin ? secim === null ? "Bu ürün kayıtlı. Stoğa eklenecek kartı seçin." : "Bu ürün kayıtlı. Miktar mevcut stoğa eklenecek." : "Bu ürün daha önce kaydedilmiş olabilir. Birini seçin."}</p>
      {eslesmeler.map(e => <label key={e.id}>
        <input type="radio" name="kayit-sekli" checked={secim === e.id} onChange={() => setSecim(e.id)} />
        <span><strong>{e.kod}</strong> {e.ad}<small>{e.kaynak} · stokta {yaz(e.stokMiktari)} {e.birim}{e.durum === "Pasif" ? " · Pasif kart" : ""}</small></span>
      </label>)}
      <label><input type="radio" name="kayit-sekli" checked={secim === "yeni"} onChange={() => setSecim("yeni")} /><span><strong>Hiçbiri değil</strong><small>{kesin ? "Ürün kodunu düzeltip yeni kart aç" : "Yeni ürün kartı aç"}</small></span></label>
    </div>}

    {secim !== null && <>
      <div className={styles.miktar}>
        <label htmlFor="ai-miktar">{mevcut ? "Eklenecek miktar" : "Stok miktarı"}<b aria-hidden="true"> *</b></label>
        <div>
          <button type="button" aria-label="Azalt" onClick={() => adimla(-1)}>−</button>
          <input id="ai-miktar" inputMode="decimal" autoComplete="off" value={form.miktar} onChange={e => setForm({ ...form, miktar: e.target.value })} onBlur={() => { if (!Number.isNaN(miktar)) setForm({ ...form, miktar: yaz(miktar) }); }} />
          <button type="button" aria-label="Artır" onClick={() => adimla(1)}>+</button>
        </div>
        {mevcut ? <output htmlFor="ai-miktar">{Number.isNaN(miktar) ? mevcut.birim : `${yaz(mevcut.stokMiktari)} → ${yaz(mevcut.stokMiktari + miktar)} ${mevcut.birim}`}</output>
          : <input aria-label="Birim" className={styles.birim} maxLength={40} value={form.birim} onChange={e => setForm({ ...form, birim: e.target.value })} />}
      </div>

      <div className={styles.alanlar}>
        {secim === "yeni" && <>
          {alan("kod", "Ürün kodu", 80, { zorunlu: true })}
          {alan("marka", "Marka", 160)}
          {alan("ad", "Ürün adı", 220, { zorunlu: true, genis: true })}
          {alan("orijinalAd", "Etiketteki ad", 220, { genis: true })}
          {alan("kategori", "Kategori", 60, { liste: "ai-kategoriler" })}
          <datalist id="ai-kategoriler">{kategoriler.map(k => <option key={k} value={k} />)}</datalist>
          <label><span>Kaynak</span><select value={form.kaynak} onChange={e => setForm({ ...form, kaynak: e.target.value })}>{kaynaklar.map(k => <option key={k}>{k}</option>)}</select></label>
          {alan("barkod", "Barkod (EAN-13)", 13, { not: form.barkod ? undefined : etiketBarkodu ? `Etiketteki ${etiketBarkodu} EAN-13 değil; yeni barkod oluşturulur.` : "Boş bırakılırsa otomatik oluşturulur." })}
          {alan("depoYeri", "Depodaki yeri", 220)}
        </>}
        {alan("lot", "Lot no", 120)}
        {alan("seriNo", "Seri no", 80)}
        {alan("skt", "Son kullanma tarihi", 10, { tip: "date" })}
        {secim === "yeni" && <>
          {alan("casNo", "CAS no", 80)}
          <label className={styles.genis}><span>Kısa açıklama</span><textarea rows={2} maxLength={1000} value={form.kisaAciklama} onChange={e => setForm({ ...form, kisaAciklama: e.target.value })} /></label>
          <label className={styles.genis}><span>Teknik bilgiler</span><textarea rows={5} maxLength={8000} value={form.teknikBilgi} onChange={e => setForm({ ...form, teknikBilgi: e.target.value })} /></label>
        </>}
      </div>
    </>}
  </fieldset>;
}
