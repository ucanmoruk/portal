"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/app/styles/table.module.css";
import own from "./urun.module.css";

type Urun = {
  id: number; urunAdi: string; barkod: string; nominalMiktar: string; durum: string;
  icerikKaynak: string; updatedAt: string; gorseller: string[];
};

const BOS_FORM = { urunAdi: "", barkod: "", nominalMiktar: "", kisaOzellik: "" };

export default function UrunListesiClient() {
  const router = useRouter();
  const [urunler, setUrunler] = useState<Urun[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(BOS_FORM);
  const [dosya, setDosya] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [silinecek, setSilinecek] = useState<Urun | null>(null);

  const yukle = useCallback(async (s: string) => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch(`/api/root-koz-urun?search=${encodeURIComponent(s)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Ürünler alınamadı.");
      setUrunler(d.urunler);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ürünler alınamadı.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => yukle(search), 250);
    return () => clearTimeout(t);
  }, [search, yukle]);

  async function kaydet(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (dosya) fd.append("anaGorsel", dosya);
      const r = await fetch("/api/root-koz-urun", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Ürün kaydedilemedi.");
      router.push(`/laboratuvar/root-kozmetik/urun-listesi/${d.id}`);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Ürün kaydedilemedi.");
      setSaving(false);
    }
  }

  async function sil() {
    if (!silinecek) return;
    await fetch(`/api/root-koz-urun/${silinecek.id}`, { method: "DELETE" });
    setSilinecek(null);
    yukle(search);
  }

  // Trendyol seti: g1, g2, t3, t4, t5
  const sablonSayisi = (u: Urun) => u.gorseller.filter(g => ["g1", "g2", "t3", "t4", "t5"].includes(g)).length;

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Ürün Listesi</h1>
          <p className={styles.pageSubtitle}>Ürün kartı, pazar yeri / sosyal medya görselleri ve yönetmeliğe uygun açıklamalar</p>
        </div>
        <button className={styles.addBtn} onClick={() => { setForm(BOS_FORM); setDosya(null); setFormError(""); setModal(true); }}>
          + Yeni ürün
        </button>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <div className={styles.searchBox}>
            <input className={styles.searchInput} placeholder="Ürün adı veya barkod ara…" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>
        <span className={styles.totalCount}>{urunler.length} ürün</span>
      </div>

      {error && <div className={styles.errorBar}>{error}</div>}

      <div className={styles.tableCard}>
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th style={{ width: 72 }}>Görsel</th>
                <th>Ürün adı</th>
                <th>Barkod</th>
                <th>Nominal miktar</th>
                <th>Trendyol görselleri</th>
                <th>İçerik</th>
                <th style={{ width: 80 }} />
              </tr>
            </thead>
            <tbody>
              {!loading && urunler.length === 0 && (
                <tr><td colSpan={7} className={styles.empty}>Henüz ürün yok. &quot;Yeni ürün&quot; ile ilk ürünü ekleyin.</td></tr>
              )}
              {urunler.map(u => (
                <tr key={u.id} className={own.clickRow} onClick={() => router.push(`/laboratuvar/root-kozmetik/urun-listesi/${u.id}`)}>
                  <td>
                    {u.gorseller.includes("ana")
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img className={own.thumb} src={`/api/root-koz-urun/${u.id}/gorsel/ana?v=${encodeURIComponent(u.updatedAt)}`} alt="" loading="lazy" />
                      : <div className={own.thumbEmpty}>—</div>}
                  </td>
                  <td className={styles.tdName}>{u.urunAdi}</td>
                  <td className={styles.tdMono}>{u.barkod || "—"}</td>
                  <td>{u.nominalMiktar || "—"}</td>
                  <td><span className={`${styles.badge} ${sablonSayisi(u) === 5 ? styles.badgeGreen : styles.badgeGray}`}>{sablonSayisi(u)}/5</span></td>
                  <td>
                    {!u.icerikKaynak
                      ? <span className={`${styles.badge} ${styles.badgeGray}`}>Yok</span>
                      : <span className={`${styles.badge} ${u.durum === "Onaylandı" ? styles.badgeGreen : styles.badgeGray}`}>{u.durum} · {u.icerikKaynak}</span>}
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    <div className={styles.actionBtns}>
                      <button className={styles.deleteBtn} title="Sil" onClick={() => setSilinecek(u)}>✕</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modal && (
        <div className={styles.modalOverlay} onClick={() => !saving && setModal(false)}>
          <form className={styles.modal} onClick={e => e.stopPropagation()} onSubmit={kaydet}>
            <div className={styles.modalHeader}>
              <h2>Yeni ürün</h2>
              <button type="button" className={styles.modalClose} onClick={() => setModal(false)}>✕</button>
            </div>
            <div className={styles.modalBody}>
              {formError && <div className={styles.formError}>{formError}</div>}
              <div className={styles.formGrid}>
                <div className={`${styles.formGroup} ${styles.colSpan2}`}>
                  <label>Ürün adı <span className={styles.required}>*</span></label>
                  <input value={form.urunAdi} onChange={e => setForm({ ...form, urunAdi: e.target.value })} required autoFocus />
                </div>
                <div className={styles.formGroup}>
                  <label>Barkod</label>
                  <input value={form.barkod} onChange={e => setForm({ ...form, barkod: e.target.value })} inputMode="numeric" placeholder="869…" />
                </div>
                <div className={styles.formGroup}>
                  <label>Nominal miktar</label>
                  <input value={form.nominalMiktar} onChange={e => setForm({ ...form, nominalMiktar: e.target.value })} placeholder="50 ml" />
                </div>
                <div className={`${styles.formGroup} ${styles.colSpan2}`}>
                  <label>Kısa özellik</label>
                  <textarea rows={4} value={form.kisaOzellik} onChange={e => setForm({ ...form, kisaOzellik: e.target.value })}
                    placeholder="Ürünün ne olduğu, cilt/saç tipi, öne çıkan bileşenler, kullanım şekli… (AI yalnızca buradaki bilgilere dayanır)" />
                </div>
                <div className={`${styles.formGroup} ${styles.colSpan2}`}>
                  <label>Ürün ana görseli</label>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setDosya(e.target.files?.[0] || null)} />
                </div>
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button type="button" className={styles.cancelBtn} onClick={() => setModal(false)} disabled={saving}>Vazgeç</button>
              <button type="submit" className={styles.saveBtn} disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet ve devam et"}</button>
            </div>
          </form>
        </div>
      )}

      {silinecek && (
        <div className={styles.modalOverlay} onClick={() => setSilinecek(null)}>
          <div className={`${styles.modal} ${styles.modalSm}`} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}><h2>Ürünü sil</h2></div>
            <div className={styles.modalBody}><p className={styles.deleteWarning}>&quot;{silinecek.urunAdi}&quot; listeden kaldırılacak.</p></div>
            <div className={styles.modalFooter}>
              <button className={styles.cancelBtn} onClick={() => setSilinecek(null)}>Vazgeç</button>
              <button className={styles.deleteBtnPrimary} onClick={sil}>Sil</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
