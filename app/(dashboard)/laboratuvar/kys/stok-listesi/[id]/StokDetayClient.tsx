"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */

import KysProductFields, { emptyKysProduct, type ProductDraft } from "../../urun-listesi/KysProductFields";
import KysProductGallery, { type StockPhoto } from "../../urun-listesi/KysProductGallery";
import { useRouter } from "next/navigation";
import { KYS_STOCK_SOURCES } from "@/lib/kysStockSources";
import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import styles from "@/app/styles/table.module.css";
import kys from "../../kys.module.css";

type Birim = { id: number; ad: string };

type Detail = {
  stock: any;
  movements: any[];
  balances: any[];
  certificates: any[];
  images: StockPhoto[];
};

const today = () => new Date().toISOString().slice(0, 10);
const stockEditFields = [["kaynak", "Kaynak"], ["kod", "Kod"], ["ad", "Ürün adı"], ["name", "İngilizce adı"], ["barkod", "Barkod"], ["malzemeTuru", "Tür"], ["casNo", "CAS No"], ["ambalaj", "Ambalaj"], ["saklamaKosullari", "Saklama koşulları"], ["kritikLimit", "Kritik limit"], ["birim", "Birim"], ["stokDurumu", "Stok durumu"], ["ozellik", "Özellik"]] as const;
const productHiddenEditFields: string[] = ["casNo", "ambalaj", "kritikLimit", "stokDurumu"];

function fmt(value: number) {
  return Number(value || 0).toLocaleString("tr-TR", { maximumFractionDigits: 4 });
}

function dateFmt(value?: string | null) {
  if (!value) return "-";
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(value).slice(0, 10);
}

/** Hareket kaydının tarih ve saati (DB yerel saati). */
function dateTimeFmt(value?: string | null) {
  const time = String(value ?? "").match(/^\d{4}-\d{2}-\d{2}[ T](\d{2}:\d{2})/);
  return time ? `${dateFmt(value)} ${time[1]}` : dateFmt(value);
}

export default function StokDetayClient({ id, products = false }: { id: number; products?: boolean }) {
  const router = useRouter();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [birimler, setBirimler] = useState<Birim[]>([]);
  const [tab, setTab] = useState<"bilgi" | "hareket" | "sertifika">("bilgi");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [moveOpen, setMoveOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [moveForm, setMoveForm] = useState({
    hareketTipi: "Giriş",
    miktar: "",
    birim: "Adet",
    marka: "",
    lot: "",
    skt: "",
    stokGirisTarihi: today(),
    kaynakBirimId: "",
    hedefBirimId: "",
    aciklama: "",
  });
  const [uploading, setUploading] = useState(false);
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certMovementId, setCertMovementId] = useState("");
  const [certInputKey, setCertInputKey] = useState(0);
  const [imageUploading, setImageUploading] = useState(false);
  const [product, setProduct] = useState<ProductDraft>({ ...emptyKysProduct });
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);

  function certificateUrl(c: any, inline = false) {
    const base = c.kaynak === "talep"
      ? `/api/kys/talepler/${c.talepId}/belgeler/${c.id}`
      : `/api/kys/sertifikalar/${c.id}`;
    return inline ? `${base}?inline=1` : base;
  }

  function openEdit() {
    setProduct({ ...emptyKysProduct, ...detail?.stock.urun });
    setEditForm(Object.fromEntries(stockEditFields.map(([key]) => [key, String(detail?.stock[key] ?? "")])));
    setFormError("");
    setEditOpen(true);
  }

  async function saveStock() {
    if (saving) return;
    setSaving(true); setFormError("");
    try {
      const r = await fetch(`/api/kys/stoklar/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...editForm, ...(detail?.stock.kaynak !== "Unique" ? { urun: product } : {}) }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Stok kartı kaydedilemedi.");
      setEditOpen(false); await fetchDetail();
    } catch (e: any) { setFormError(e.message); }
    finally { setSaving(false); }
  }

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/kys/stoklar/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Stok detayı alınamadı.");
      if ((json.stock.kaynak !== "Unique") !== products) {
        router.replace(`/laboratuvar/kys/${json.stock.kaynak === "Unique" ? "stok-listesi" : "urun-listesi"}/${id}`);
      }
      setDetail(json);
      setMoveForm(f => ({ ...f, birim: json.stock?.birim || "Adet" }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [id, products, router]);

  useEffect(() => { fetchDetail(); }, [fetchDetail]);
  useEffect(() => {
    fetch("/api/kys/birimler").then(r => r.json()).then(j => setBirimler(j.data || [])).catch(() => {});
  }, []);

  async function saveMovement() {
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch(`/api/kys/stoklar/${id}/hareketler`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...moveForm,
          kaynakBirimId: moveForm.kaynakBirimId ? Number(moveForm.kaynakBirimId) : null,
          hedefBirimId: moveForm.hedefBirimId ? Number(moveForm.hedefBirimId) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Hareket kaydedilemedi.");
      setMoveOpen(false);
      fetchDetail();
    } catch (e: any) {
      setFormError(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function uploadCert() {
    if (!certFile || !certMovementId) {
      setError("PDF dosyasını ve sertifikanın ait olduğu marka / lot kaydını seçin.");
      return;
    }
    setUploading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", certFile);
      fd.append("hareketId", certMovementId);
      const res = await fetch(`/api/kys/stoklar/${id}/sertifikalar`, { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Sertifika yüklenemedi.");
      setCertFile(null);
      setCertMovementId("");
      setCertInputKey(key => key + 1);
      await fetchDetail();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  }

  async function uploadImage(file: File | undefined) {
    if (!file) return;
    setImageUploading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/kys/stoklar/${id}/gorsel`, { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Görsel yüklenemedi.");
      fetchDetail();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setImageUploading(false);
    }
  }

  if (loading && !detail) return <div className={styles.tableCard}><div className={styles.empty}>Yükleniyor...</div></div>;
  if (error && !detail) return <div className={styles.errorBanner}>{error}</div>;
  if (!detail) return null;
  const s = detail.stock;

  return (
    <>
      {error && <div className={styles.errorBanner}>{error}</div>}
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <Link href={`/laboratuvar/kys/${products ? "urun-listesi" : "stok-listesi"}`} className={styles.cancelBtn}>← {products ? "Ürün listesi" : "Stok listesi"}</Link>
          <span className={`${kys.pill} ${s.kritikMi ? kys.pillDanger : kys.pillOk}`}>
            {fmt(s.stokMiktari)} {s.birim}
          </span>
        </div>
        <div className={styles.toolbarRight}>
          <button className={styles.cancelBtn} onClick={openEdit}>Stok kartını düzenle</button>
          <Link href={`/laboratuvar/kys/stok-karti-yazdir/${id}`} className={styles.addBtn}>Stok kartı yazdır</Link>
        </div>
      </div>

      <div className={styles.tableCard} style={{ padding: 16 }}>
        <div className={kys.tabs}>
          {[
            ["bilgi", "Stok Bilgileri"],
            ["hareket", "Stok Giriş / Çıkış ve Durum"],
            ["sertifika", "Stok Sertifikaları"],
          ].map(([key, label]) => (
            <button key={key} className={`${kys.tabButton} ${tab === key ? kys.tabButtonActive : ""}`} onClick={() => setTab(key as any)}>
              {label}
            </button>
          ))}
        </div>

        {tab === "bilgi" && (
          <div className={kys.stockInfoGrid}>
            <div className={kys.stockVisualPanel}>
              <div className={kys.stockVisualBox}>
                {(s.hasImage || detail.images.length > 0) ? (
                  <Image
                    src={`/api/kys/stoklar/${id}/gorsel?v=${encodeURIComponent(s.updatedAt || "")}`}
                    alt={s.ad || "Stok görseli"}
                    width={132}
                    height={132}
                    unoptimized
                    className={kys.stockVisualImg}
                  />
                ) : (
                  <div className={kys.stockVisualEmpty}>Ürün görseli yok</div>
                )}
              </div>
              <div className={kys.stockVisualInfo}>
                <div className={kys.detailLabel}>Ürün görseli</div>
                <div className={kys.formHint}>Stok kartında ürüne ait fotoğrafı saklayabilirsiniz. JPG, PNG veya WebP gibi görseller desteklenir.</div>
                {!products && <div className={kys.inlineActions}>
                  <input className={kys.fileInput} aria-label="Ürün görseli seç" type="file" accept="image/*" onChange={e => uploadImage(e.target.files?.[0])} disabled={imageUploading} />
                  <span className={kys.formHint}>{imageUploading ? "Yükleniyor..." : s.gorselDosyaAdi || "Görsel seçin"}</span>
                </div>}
              </div>
            </div>
            {[
              ["Ürün adı", s.ad],
              ["İngilizce adı", s.name],
              ["Özellik", s.ozellik],
              ["Barkod", s.barkod],
              ...(products ? [["Kaynak", s.kaynak]] : []),
              ["Malzeme türü", s.malzemeTuru],
              ["Kod", s.kod],
              ...(products ? [] : [["Cas No", s.casNo], ["Ambalaj", s.ambalaj]]),
              [products ? "Depodaki Yeri" : "Saklama Koşulları", s.saklamaKosullari],
              ...(products ? [] : [["Kritik Limit", `${fmt(s.kritikLimit)} ${s.birim}`], ["Stok Durumu", s.stokDurumu]]),
              ["Birim", s.birim],
            ].map(([label, value]) => (
              <div className={`${kys.detailItem} ${label === "Özellik" ? kys.stockInfoFull : ["Ürün adı", "İngilizce adı", "Saklama Koşulları", "Depodaki Yeri"].includes(label) ? kys.stockInfoWide : ""}`} key={label}>
                <div className={kys.detailLabel}>{label}</div>
                <div className={kys.detailValue}>{value || "-"}</div>
              </div>
            ))}
          </div>
        )}

        {tab === "bilgi" && products && <>
          <section className={kys.productSection}>
            <h2>Ürün ve web bilgileri</h2>
            <div className={kys.detailGrid}>
              {[
                ["Kategori", s.urun.kategori], ["Marka", s.urun.marka],
                ["Satış fiyatı (KDV hariç)", s.urun.satisFiyati == null ? "—" : `${fmt(s.urun.satisFiyati)} ${s.urun.paraBirimi}`],
                ["Liste fiyatı (KDV hariç)", s.urun.listeFiyati == null ? "—" : `${fmt(s.urun.listeFiyati)} ${s.urun.paraBirimi}`],
                ["KDV oranı", s.urun.kdvOrani == null ? "—" : `%${fmt(s.urun.kdvOrani)}`],
                ["Tedarik durumu", s.urun.tedarikDurumu], ["Teslim süresi", s.urun.teslimSuresi],
                ["Web seçimi", s.urun.webSecili ? "Senkronizasyon için seçili" : "Seçilmedi"],
                ["Web ürün kimliği", s.urun.webUrunId], ["Web adresi", s.urun.webSlug],
              ].map(([label, value]) => <div className={kys.detailItem} key={label}><div className={kys.detailLabel}>{label}</div><div className={kys.detailValue}>{value || "—"}</div></div>)}
            </div>
            <div className={kys.productDescription}><strong>Kısa açıklama</strong><p>{s.urun.kisaAciklama || "—"}</p><strong>Ürün açıklaması</strong><p>{s.urun.urunAciklamasi || "—"}</p></div>
            <p className={kys.formHint}>Web seçimi hazırlık içindir; henüz siteyle senkronizasyon yapılmıyor. SKU olarak stok kodu kullanılır.</p>
          </section>
          <KysProductGallery stockId={id} images={detail.images} hasOriginal={s.hasOriginalImage} onChanged={fetchDetail} />
        </>}

        {tab === "hareket" && (
          <div style={{ display: "grid", gap: 16 }}>
            <div className={kys.inlineActions}>
              <button className={styles.addBtn} onClick={() => setMoveOpen(true)}>+ Stok hareketi</button>
              <span className={kys.formHint}>Giriş, çıkış ve birimler arası aktarım izlenebilir şekilde saklanır.</span>
            </div>
            <div className={kys.detailGrid}>
              {detail.balances.length === 0 ? (
                <div className={kys.detailItem}><div className={kys.detailValue}>Birim bazlı stok yok</div></div>
              ) : detail.balances.map(b => (
                <div className={kys.detailItem} key={b.id}>
                  <div className={kys.detailLabel}>{b.birimAd}</div>
                  <div className={kys.detailValue}>{fmt(b.miktar)} {s.birim}</div>
                </div>
              ))}
            </div>
            <table className={kys.miniTable}>
              <thead><tr><th>Tarih</th><th>Tip</th><th>Miktar</th><th>Birim hareketi</th><th>Marka / Lot / SKT</th><th>Kullanıcı</th><th>Açıklama</th></tr></thead>
              <tbody>
                {detail.movements.length === 0 ? <tr><td colSpan={7}>Henüz hareket yok.</td></tr> : detail.movements.map(h => (
                  <tr key={h.id}>
                    <td>{dateTimeFmt(h.createdAt)}</td>
                    <td><span className={kys.pill}>{h.hareketTipi}</span></td>
                    <td>{fmt(h.miktar)} {h.birim}</td>
                    <td>{h.kaynakBirimAd || "-"} → {h.hedefBirimAd || "-"}</td>
                    <td>{h.marka || "-"} / {h.lot || "-"} / {dateFmt(h.skt)}</td>
                    <td>{h.kullaniciAd || "-"}</td>
                    <td>{h.talepId && h.siparis ? <Link className={kys.requestLink} href={`/laboratuvar/kys/talep-listesi/${h.talepId}`}>Sipariş: {h.talepNo}</Link> : h.aciklama || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "sertifika" && (
          <div style={{ display: "grid", gap: 14 }}>
            <div className={kys.detailGrid}>
              <div className={styles.formGroup}>
                <label htmlFor="certificate-movement">Marka / lot stok kaydı</label>
                <select id="certificate-movement" value={certMovementId} onChange={e => setCertMovementId(e.target.value)} disabled={uploading}>
                  <option value="">Seçin</option>
                  {detail.movements.filter(h => h.marka || h.lot).map(h => (
                    <option key={h.id} value={h.id}>{h.marka || "Markasız"} / {h.lot || "Lotsuz"} / SKT: {dateFmt(h.skt)}</option>
                  ))}
                </select>
              </div>
              <div className={styles.formGroup}>
                <label htmlFor="certificate-file">Sertifika PDF</label>
                <input key={certInputKey} id="certificate-file" className={kys.fileInput} type="file" accept="application/pdf,.pdf" onChange={e => setCertFile(e.target.files?.[0] || null)} disabled={uploading} />
              </div>
            </div>
            <div className={kys.inlineActions}>
              <button className={styles.addBtn} type="button" onClick={uploadCert} disabled={uploading || !certFile || !certMovementId}>{uploading ? "Yükleniyor..." : "PDF sertifikayı yükle"}</button>
              <span className={kys.formHint}>Belge, seçtiğiniz marka ve lot kaydıyla eşleştirilir.</span>
            </div>
            <table className={kys.miniTable}>
              <thead><tr><th>Dosya</th><th>Marka</th><th>Lot</th><th>SKT</th><th>Yükleyen</th><th>Yükleme tarihi</th><th></th></tr></thead>
              <tbody>
                {detail.certificates.length === 0 ? <tr><td colSpan={7}>Sertifika yüklenmemiş.</td></tr> : detail.certificates.map(c => (
                  <tr key={`${c.kaynak}-${c.id}`}>
                    <td>{c.dosyaAdi}</td>
                    <td>{c.marka || "-"}</td>
                    <td>{c.lot || "-"}</td>
                    <td>{dateFmt(c.skt)}</td>
                    <td>{c.yukleyenAd || "-"}</td>
                    <td>{dateFmt(c.createdAt)}</td>
                    <td>
                      {c.mimeType === "application/pdf" ? (
                        <button className={styles.cancelBtn} type="button" onClick={() => setPreview({ url: certificateUrl(c, true), name: c.dosyaAdi })}>Önizle</button>
                      ) : (
                        <a className={styles.cancelBtn} href={certificateUrl(c)}>İndir</a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {preview && (
        <div className={styles.modalOverlay} onMouseDown={e => { if (e.target === e.currentTarget) setPreview(null); }}>
          <div className={styles.modal} style={{ width: "min(1000px, 94vw)", maxWidth: 1000, height: "88vh" }} role="dialog" aria-modal="true" aria-labelledby="certificate-preview-title">
            <div className={styles.modalHeader}>
              <h2 id="certificate-preview-title">{preview.name}</h2>
              <button type="button" className={styles.modalClose} aria-label="Kapat" onClick={() => setPreview(null)}>×</button>
            </div>
            <div className={styles.modalBody} style={{ padding: 0, flex: 1, minHeight: 0 }}>
              <iframe title={`${preview.name} PDF önizleme`} src={preview.url} style={{ width: "100%", height: "100%", border: 0 }} />
            </div>
            <div className={styles.modalFooter}>
              <button type="button" className={styles.cancelBtn} onClick={() => setPreview(null)}>Kapat</button>
              <a className={styles.saveBtn} href={preview.url} target="_blank" rel="noreferrer">Yeni sekmede aç</a>
            </div>
          </div>
        </div>
      )}

      {editOpen && (
        <div className={styles.modalOverlay}>
          <form className={styles.modal} style={{ maxWidth: 820 }} role="dialog" aria-modal="true" aria-labelledby="stock-edit-title" onSubmit={e => { e.preventDefault(); void saveStock(); }}>
            <div className={styles.modalHeader}><h2 id="stock-edit-title">Stok kartını düzenle</h2><button type="button" disabled={saving} className={styles.modalClose} aria-label="Kapat" onClick={() => setEditOpen(false)}>×</button></div>
            <div className={styles.modalBody}>
              {formError && <div role="alert" className={styles.formError}>{formError}</div>}
              <div className={`${styles.formGrid} ${kys.supplierGrid}`}>
                {stockEditFields.filter(([key]) => products ? !productHiddenEditFields.includes(key) : key !== "kaynak").map(([key, label]) => <div key={key} className={`${styles.formGroup} ${["ad", "name", "ozellik", "saklamaKosullari"].includes(key) ? kys.supplierFullWidth : ""}`}>
                  <label htmlFor={`stock-edit-${key}`}>{products && key === "saklamaKosullari" ? "Depodaki Yeri" : label}{["ad", "kod"].includes(key) && <span className={styles.required}> *</span>}</label>
                  {key === "stokDurumu" ? <select id={`stock-edit-${key}`} disabled={saving} value={editForm[key] || "Aktif"} onChange={e => setEditForm(f => ({ ...f, [key]: e.target.value }))}><option>Aktif</option><option>Pasif</option></select>
                    : key === "kaynak" ? <select id={`stock-edit-${key}`} disabled={saving} aria-label="Kaynak" value={editForm[key] || "Unique"} onChange={e => setEditForm(f => ({ ...f, [key]: e.target.value }))}>{KYS_STOCK_SOURCES.filter(source => source !== "Unique").map(source => <option key={source}>{source}</option>)}</select> : key === "ozellik" ? <textarea id={`stock-edit-${key}`} rows={3} disabled={saving} value={editForm[key] || ""} onChange={e => setEditForm(f => ({ ...f, [key]: e.target.value }))} />
                    : <input id={`stock-edit-${key}`} required={["ad", "kod"].includes(key)} disabled={saving} inputMode={key === "kritikLimit" ? "decimal" : products && key === "barkod" ? "numeric" : undefined} maxLength={products && key === "barkod" ? 13 : undefined} value={editForm[key] || ""} onChange={e => setEditForm(f => ({ ...f, [key]: e.target.value }))} />}
                  {products && key === "barkod" && <span className={kys.formHint}>EAN-13 (13 hane). Boş bırakılırsa otomatik oluşturulur.</span>}
                </div>)}
              </div>
              {products && <KysProductFields value={product} onChange={setProduct} disabled={saving} />}
            </div>
            <div className={styles.modalFooter}><button type="button" disabled={saving} className={styles.cancelBtn} onClick={() => setEditOpen(false)}>Vazgeç</button><button type="submit" className={styles.saveBtn} disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</button></div>
          </form>
        </div>
      )}
      {moveOpen && (
        <div className={styles.modalOverlay}>
          <div className={styles.modal} style={{ maxWidth: 760 }}>
            <div className={styles.modalHeader}>
              <h2>Stok hareketi</h2>
              <button className={styles.modalClose} onClick={() => setMoveOpen(false)}>×</button>
            </div>
            <div className={styles.modalBody}>
              {formError && <div className={styles.formError}>{formError}</div>}
              <div className={styles.formGrid3}>
                <div className={styles.formGroup}><label>Hareket tipi</label><select value={moveForm.hareketTipi} onChange={e => setMoveForm(f => ({ ...f, hareketTipi: e.target.value }))}><option>Giriş</option><option>Çıkış</option><option>Aktarma</option></select></div>
                <div className={styles.formGroup}><label>Miktar</label><input value={moveForm.miktar} onChange={e => setMoveForm(f => ({ ...f, miktar: e.target.value }))} /></div>
                <div className={styles.formGroup}><label>Birim</label><input value={moveForm.birim} onChange={e => setMoveForm(f => ({ ...f, birim: e.target.value }))} /></div>
                <div className={styles.formGroup}><label>Kaynak birim</label><select value={moveForm.kaynakBirimId} onChange={e => setMoveForm(f => ({ ...f, kaynakBirimId: e.target.value }))}><option value="">Seçiniz</option>{birimler.map(b => <option key={b.id} value={b.id}>{b.ad}</option>)}</select></div>
                <div className={styles.formGroup}><label>Hedef birim</label><select value={moveForm.hedefBirimId} onChange={e => setMoveForm(f => ({ ...f, hedefBirimId: e.target.value }))}><option value="">Seçiniz</option>{birimler.map(b => <option key={b.id} value={b.id}>{b.ad}</option>)}</select></div>
                <div className={styles.formGroup}><label>Giriş tarihi</label><input type="date" value={moveForm.stokGirisTarihi} onChange={e => setMoveForm(f => ({ ...f, stokGirisTarihi: e.target.value }))} /></div>
                <div className={styles.formGroup}><label>Marka</label><input value={moveForm.marka} onChange={e => setMoveForm(f => ({ ...f, marka: e.target.value }))} /></div>
                <div className={styles.formGroup}><label>Lot</label><input value={moveForm.lot} onChange={e => setMoveForm(f => ({ ...f, lot: e.target.value }))} /></div>
                <div className={styles.formGroup}><label>SKT</label><input type="date" value={moveForm.skt} onChange={e => setMoveForm(f => ({ ...f, skt: e.target.value }))} /></div>
                <div className={`${styles.formGroup} ${styles.colSpan3}`}><label>Açıklama</label><textarea rows={3} value={moveForm.aciklama} onChange={e => setMoveForm(f => ({ ...f, aciklama: e.target.value }))} /></div>
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button className={styles.cancelBtn} onClick={() => setMoveOpen(false)}>Vazgeç</button>
              <button className={styles.saveBtn} disabled={saving} onClick={saveMovement}>{saving ? "Kaydediliyor..." : "Kaydet"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
