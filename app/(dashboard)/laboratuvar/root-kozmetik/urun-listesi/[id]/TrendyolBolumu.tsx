"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "@/app/styles/table.module.css";
import own from "../urun.module.css";
import { KDV_ORANLARI, bosTrendyol, type TrendyolVeri } from "@/lib/rootKozUrunTrendyolVeri";

type Ayar = { ayarli: boolean; admin: boolean; ortam: "prod" | "stage"; sellerId?: string; anahtarVar?: boolean };
type Kontrol = { ayarli: boolean; eksikler: string[]; gorselSayisi: number } | null;
type Ozellik = { id: number; ad: string; zorunlu: boolean; ozelDeger: boolean; coklu: boolean; varyant: boolean; degerler: { id: number; ad: string }[] };

const sayi = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
const DURUM_RENK: Record<string, string> = { "Onaylandı": "badgeGreen", "Onay bekliyor": "badgeGray", "Kuyrukta": "badgeGray" };

/** Ürünün Trendyol bilgileri, onaya gönderim ve durum takibi. `yenile` değişince yeniden yüklenir (ör. içerik onaylandığında). */
export default function TrendyolBolumu({ id, yenile }: { id: number; yenile: number }) {
  const [ayar, setAyar] = useState<Ayar | null>(null);
  const [veri, setVeri] = useState<TrendyolVeri>(bosTrendyol());
  const [kontrol, setKontrol] = useState<Kontrol>(null);
  const [ozellikler, setOzellikler] = useState<Ozellik[]>([]);
  const [sabit, setSabit] = useState<{ kargo: { code: string; name: string }[]; adres: { id: number; tur: string; sevkiyat: boolean; iade: boolean; varsayilan: boolean; metin: string }[] }>({ kargo: [], adres: [] });
  const [markaQ, setMarkaQ] = useState("");
  const [markalar, setMarkalar] = useState<{ id: number; name: string }[] | null>(null);
  const [kategoriQ, setKategoriQ] = useState("");
  const [kategoriler, setKategoriler] = useState<{ id: number; ad: string; yol: string }[] | null>(null);
  const [mesgul, setMesgul] = useState("");
  const [hata, setHata] = useState("");
  const [bilgi, setBilgi] = useState("");
  const [ayarModal, setAyarModal] = useState(false);

  const istek = useCallback(async (url: string, init?: RequestInit) => {
    const r = await fetch(url, init);
    const d = await r.json().catch(() => ({}));
    if (!r.ok && !d.eksikler) throw new Error(d.error || d.mesaj || "İşlem başarısız.");
    return d;
  }, []);

  const ozellikYukle = useCallback(async (categoryId: number) => {
    try { setOzellikler((await istek(`/api/root-koz-urun/trendyol/sozluk?tip=ozellik&id=${categoryId}`)).sonuc); }
    catch (e) { setHata(e instanceof Error ? e.message : "Kategori özellikleri alınamadı."); }
  }, [istek]);

  const yukle = useCallback(async () => {
    try {
      const a: Ayar = await istek("/api/root-koz-urun/trendyol/ayarlar");
      setAyar(a);
      const d = await istek(`/api/root-koz-urun/${id}/trendyol`);
      setVeri(d.veri); setKontrol(d.kontrol);
      if (a.ayarli) {
        istek("/api/root-koz-urun/trendyol/sozluk?tip=sabitler").then(setSabit).catch(() => {});
        if (d.veri.categoryId) ozellikYukle(d.veri.categoryId);
      }
    } catch (e) { setHata(e instanceof Error ? e.message : "Trendyol bilgileri alınamadı."); }
  }, [id, istek, ozellikYukle]);

  useEffect(() => { yukle(); }, [yukle, yenile]);

  async function islem(ad: string, fn: () => Promise<void>) {
    setMesgul(ad); setHata(""); setBilgi("");
    try { await fn(); } catch (e) { setHata(e instanceof Error ? e.message : "İşlem başarısız."); } finally { setMesgul(""); }
  }

  const markaAra = () => islem("marka", async () => setMarkalar((await istek(`/api/root-koz-urun/trendyol/sozluk?tip=marka&q=${encodeURIComponent(markaQ)}`)).sonuc));
  const kategoriAra = () => islem("kategori", async () => setKategoriler((await istek(`/api/root-koz-urun/trendyol/sozluk?tip=kategori&q=${encodeURIComponent(kategoriQ)}`)).sonuc));

  const kaydet = () => islem("kaydet", async () => {
    const d = await istek(`/api/root-koz-urun/${id}/trendyol`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ veri }) });
    setVeri(d.veri); setKontrol(d.kontrol);
    setBilgi("Trendyol bilgileri kaydedildi.");
  });

  const gonder = () => islem("gonder", async () => {
    const tekrar = veri.gonderim && ["Hata", "Reddedildi"].includes(veri.gonderim.durum);
    if (!confirm(tekrar ? "Ürün Trendyol'a tekrar gönderilecek. Devam edilsin mi?" : "Ürün Trendyol onay kuyruğuna gönderilecek. Devam edilsin mi?")) return;
    const d = await istek(`/api/root-koz-urun/${id}/trendyol`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ zorla: Boolean(tekrar) }) });
    if (d.eksikler?.length) setHata(`${d.mesaj} ${d.eksikler.join(", ")}`);
    else if (d.gonderildi) setBilgi(d.mesaj); else setHata(d.mesaj);
    await yukle();
  });

  const durumYenile = () => islem("durum", async () => {
    const d = await istek(`/api/root-koz-urun/${id}/trendyol?yenile=1`);
    setVeri(d.veri); setKontrol(d.kontrol);
  });

  function ozellikDegistir(o: Ozellik, metin: string) {
    const eslesen = o.degerler.find(d => d.ad.toLocaleLowerCase("tr-TR") === metin.trim().toLocaleLowerCase("tr-TR"));
    setVeri(v => {
      const diger = v.ozellikler.filter(x => x.attributeId !== o.id);
      if (!metin.trim()) return { ...v, ozellikler: diger };
      return { ...v, ozellikler: [...diger, { attributeId: o.id, ad: o.ad, deger: metin, attributeValueId: eslesen?.id, ozel: !eslesen }] };
    });
  }

  if (!ayar) return null;
  const g = veri.gonderim;
  const ozellikGecersiz = (o: Ozellik) => { const x = veri.ozellikler.find(v => v.attributeId === o.id); return Boolean(x && !x.attributeValueId && !o.ozelDeger); };

  return (
    <section className={own.kart}>
      <div className={own.kartUst}>
        <div>
          <h2 className={own.kartBaslik}>Trendyol {ayar.ayarli && ayar.ortam === "stage" && <span className={`${styles.badge} ${styles.badgeGray}`}>Test ortamı</span>}</h2>
          <p className={own.aciklama}>
            Metinler &quot;Onayla&quot; ile onaylandığında, buradaki bilgiler eksiksizse ürün Trendyol onay kuyruğuna otomatik gönderilir.
            Görseller Trendyol setindeki sırayla (en fazla 8) gider; açıklamaya içindekiler listesi eklenir.
          </p>
        </div>
        {ayar.admin && <button className={styles.cancelBtn} onClick={() => setAyarModal(true)}>API ayarları</button>}
      </div>

      {(hata || bilgi) && <div className={hata ? styles.errorBar : own.bilgiBar}>{hata || bilgi}</div>}

      {!ayar.ayarli ? (
        <div className={own.uyumPanel}>Trendyol API ayarları yapılmadı. {ayar.admin ? "\"API ayarları\" ile Satıcı ID, API Key ve API Secret girin." : "Yöneticinin API ayarlarını yapması gerekiyor."}</div>
      ) : (
        <>
          {g && (
            <div className={own.uyumPanel}>
              <div className={own.alanUst}>
                <strong>
                  Gönderim: <span className={`${styles.badge} ${styles[DURUM_RENK[g.durum] || "badgeGray"]}`}>{g.durum}</span>
                  <span className={own.ince}> · {new Date(g.tarih).toLocaleString("tr-TR")}{g.batchRequestId ? ` · İşlem: ${g.batchRequestId}` : ""}</span>
                </strong>
                <button className={own.kopyala} onClick={durumYenile} disabled={!!mesgul}>{mesgul === "durum" ? "Kontrol ediliyor…" : "Durumu yenile"}</button>
              </div>
              {g.belgeGerekli && <p className={own.kanit}>Trendyol belge istiyor: satıcı panelinden belge yükleyin.</p>}
              {g.hatalar.length > 0 && <ul>{g.hatalar.map((h, i) => <li key={i} className={own.yasak}>{h}</li>)}</ul>}
            </div>
          )}

          <div className={styles.formGrid}>
            <div className={styles.formGroup}>
              <label>Marka <span className={styles.required}>*</span>{veri.brandName && <> · <b>{veri.brandName}</b></>}</label>
              <div className={own.aramaSatir}>
                <input value={markaQ} onChange={e => setMarkaQ(e.target.value)} onKeyDown={e => e.key === "Enter" && markaAra()} placeholder="Marka adı (Trendyol'daki yazımıyla)" />
                <button className={styles.cancelBtn} onClick={markaAra} disabled={!!mesgul}>Ara</button>
              </div>
              {markalar && (
                <div className={own.sonucListe}>
                  {markalar.length === 0 && <span>Bulunamadı. Marka Trendyol&apos;da kayıtlı olmalı.</span>}
                  {markalar.map(m => <button key={m.id} onClick={() => { setVeri(v => ({ ...v, brandId: m.id, brandName: m.name })); setMarkalar(null); }}>{m.name}</button>)}
                </div>
              )}
            </div>
            <div className={styles.formGroup}>
              <label>Kategori <span className={styles.required}>*</span>{veri.categoryName && <> · <b>{veri.categoryName}</b></>}</label>
              <div className={own.aramaSatir}>
                <input value={kategoriQ} onChange={e => setKategoriQ(e.target.value)} onKeyDown={e => e.key === "Enter" && kategoriAra()} placeholder="ör. yüz serumu, nemlendirici" />
                <button className={styles.cancelBtn} onClick={kategoriAra} disabled={!!mesgul}>{mesgul === "kategori" ? "…" : "Ara"}</button>
              </div>
              {kategoriler && (
                <div className={own.sonucListe}>
                  {kategoriler.length === 0 && <span>Bulunamadı.</span>}
                  {kategoriler.map(k => (
                    <button key={k.id} onClick={() => { setVeri(v => ({ ...v, categoryId: k.id, categoryName: k.yol, ozellikler: [] })); setKategoriler(null); setOzellikler([]); ozellikYukle(k.id); }}>{k.yol}</button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {ozellikler.length > 0 && (
            <div className={own.ozellikGrid}>
              {ozellikler.map(o => {
                const secili = veri.ozellikler.find(v => v.attributeId === o.id);
                return (
                  <div key={o.id} className={styles.formGroup}>
                    <label>{o.ad}{o.zorunlu && <span className={styles.required}> *</span>}</label>
                    <input list={`ty-oz-${o.id}`} value={secili?.deger ?? ""} onChange={e => ozellikDegistir(o, e.target.value)}
                      placeholder={o.degerler.length ? "Listeden seçin" : o.ozelDeger ? "Serbest metin" : "—"}
                      className={ozellikGecersiz(o) ? own.gecersiz : undefined} />
                    {o.degerler.length > 0 && <datalist id={`ty-oz-${o.id}`}>{o.degerler.map(d => <option key={d.id} value={d.ad} />)}</datalist>}
                    {ozellikGecersiz(o) && <small className={own.yasak}>Bu özellik yalnızca listeden seçilebilir.</small>}
                  </div>
                );
              })}
            </div>
          )}

          <div className={own.ozellikGrid}>
            <div className={styles.formGroup}><label>Satış fiyatı (₺) <span className={styles.required}>*</span></label>
              <input inputMode="decimal" value={veri.salePrice ?? ""} onChange={e => setVeri(v => ({ ...v, salePrice: sayi(e.target.value) }))} /></div>
            <div className={styles.formGroup}><label>Liste fiyatı (₺) <span className={styles.required}>*</span></label>
              <input inputMode="decimal" value={veri.listPrice ?? ""} onChange={e => setVeri(v => ({ ...v, listPrice: sayi(e.target.value) }))} placeholder="≥ satış fiyatı" /></div>
            <div className={styles.formGroup}><label>KDV</label>
              <select value={veri.vatRate} onChange={e => setVeri(v => ({ ...v, vatRate: Number(e.target.value) }))}>{KDV_ORANLARI.map(k => <option key={k} value={k}>%{k}</option>)}</select></div>
            <div className={styles.formGroup}><label>Stok adedi <span className={styles.required}>*</span></label>
              <input inputMode="numeric" value={veri.quantity ?? ""} onChange={e => setVeri(v => ({ ...v, quantity: sayi(e.target.value) }))} /></div>
            <div className={styles.formGroup}><label>Desi</label>
              <input inputMode="decimal" value={veri.dimensionalWeight ?? ""} onChange={e => setVeri(v => ({ ...v, dimensionalWeight: sayi(e.target.value) }))} /></div>
            <div className={styles.formGroup}><label>Menşei</label>
              <input maxLength={2} value={veri.origin} onChange={e => setVeri(v => ({ ...v, origin: e.target.value.toUpperCase() }))} /></div>
            <div className={styles.formGroup}><label>Model kodu</label>
              <input maxLength={40} value={veri.productMainId} onChange={e => setVeri(v => ({ ...v, productMainId: e.target.value }))} placeholder="Boşsa barkod" /></div>
            <div className={styles.formGroup}><label>Stok kodu</label>
              <input maxLength={100} value={veri.stockCode} onChange={e => setVeri(v => ({ ...v, stockCode: e.target.value }))} placeholder="Boşsa barkod" /></div>
            <div className={styles.formGroup}><label>Kargo firması</label>
              <select value={veri.cargoProvider} onChange={e => setVeri(v => ({ ...v, cargoProvider: e.target.value }))}>
                <option value="">Hesap varsayılanı</option>{sabit.kargo.map(k => <option key={k.code} value={k.code}>{k.name}</option>)}
              </select></div>
            <div className={styles.formGroup}><label>Sevkiyat adresi</label>
              <select value={veri.shipmentAddressId ?? ""} onChange={e => setVeri(v => ({ ...v, shipmentAddressId: sayi(e.target.value) }))}>
                <option value="">Varsayılan</option>{sabit.adres.filter(a => a.sevkiyat).map(a => <option key={a.id} value={a.id}>{a.metin}</option>)}
              </select></div>
            <div className={styles.formGroup}><label>İade adresi</label>
              <select value={veri.returningAddressId ?? ""} onChange={e => setVeri(v => ({ ...v, returningAddressId: sayi(e.target.value) }))}>
                <option value="">Varsayılan</option>{sabit.adres.filter(a => a.iade).map(a => <option key={a.id} value={a.id}>{a.metin}</option>)}
              </select></div>
          </div>

          {kontrol && kontrol.eksikler.length > 0 && (
            <div className={own.uyumPanel}>
              <strong>Göndermek için eksikler</strong>
              <ul>{kontrol.eksikler.map((e, i) => <li key={i} className={own.kanit}>{e}</li>)}</ul>
            </div>
          )}

          <div className={own.kartAlt}>
            <span className={own.ince}>{kontrol ? `${kontrol.gorselSayisi} görsel gönderilecek` : ""}</span>
            <button className={styles.cancelBtn} onClick={kaydet} disabled={!!mesgul}>{mesgul === "kaydet" ? "Kaydediliyor…" : "Kaydet"}</button>
            {(!g || ["Hata", "Reddedildi"].includes(g.durum)) && (
              <button className={styles.saveBtn} onClick={gonder} disabled={!!mesgul || Boolean(kontrol?.eksikler.length)}>
                {mesgul === "gonder" ? "Gönderiliyor…" : g ? "Tekrar gönder" : "Şimdi gönder"}
              </button>
            )}
          </div>
        </>
      )}

      {ayarModal && <AyarModal ayar={ayar} kapat={(degisti) => { setAyarModal(false); if (degisti) yukle(); }} />}
    </section>
  );
}

function AyarModal({ ayar, kapat }: { ayar: Ayar; kapat: (degisti: boolean) => void }) {
  const [f, setF] = useState({ sellerId: ayar.sellerId || "", apiKey: "", apiSecret: "", ortam: ayar.ortam });
  const [hata, setHata] = useState("");
  const [saving, setSaving] = useState(false);
  async function kaydet(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setHata("");
    try {
      const r = await fetch("/api/root-koz-urun/trendyol/ayarlar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Kaydedilemedi.");
      kapat(true);
    } catch (err) { setHata(err instanceof Error ? err.message : "Kaydedilemedi."); setSaving(false); }
  }
  return (
    <div className={styles.modalOverlay} onClick={() => kapat(false)}>
      <form className={styles.modal} onClick={e => e.stopPropagation()} onSubmit={kaydet}>
        <div className={styles.modalHeader}><h2>Trendyol API ayarları</h2><button type="button" className={styles.modalClose} onClick={() => kapat(false)}>✕</button></div>
        <div className={styles.modalBody}>
          {hata && <div className={styles.formError}>{hata}</div>}
          <p className={own.aciklama} style={{ marginBottom: 14 }}>Bilgiler Trendyol satıcı panelinde <b>Hesap Bilgilerim → Entegrasyon Bilgileri</b> altında (yalnızca ana kullanıcı görür). Anahtarlar kaydedildikten sonra bir daha gösterilmez.</p>
          <div className={styles.formGrid}>
            <div className={styles.formGroup}><label>Satıcı ID <span className={styles.required}>*</span></label>
              <input value={f.sellerId} onChange={e => setF({ ...f, sellerId: e.target.value })} inputMode="numeric" required /></div>
            <div className={styles.formGroup}><label>Ortam</label>
              <select value={f.ortam} onChange={e => setF({ ...f, ortam: e.target.value as "prod" | "stage" })}>
                <option value="prod">Canlı</option><option value="stage">Test (IP tanımlı olmalı)</option>
              </select></div>
            <div className={styles.formGroup}><label>API Key</label>
              <input type="password" autoComplete="off" value={f.apiKey} onChange={e => setF({ ...f, apiKey: e.target.value })} placeholder={ayar.anahtarVar ? "Kayıtlı · değiştirmek için girin" : ""} /></div>
            <div className={styles.formGroup}><label>API Secret</label>
              <input type="password" autoComplete="off" value={f.apiSecret} onChange={e => setF({ ...f, apiSecret: e.target.value })} placeholder={ayar.anahtarVar ? "Kayıtlı · değiştirmek için girin" : ""} /></div>
          </div>
        </div>
        <div className={styles.modalFooter}>
          <button type="button" className={styles.cancelBtn} onClick={() => kapat(false)}>Vazgeç</button>
          <button type="submit" className={styles.saveBtn} disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</button>
        </div>
      </form>
    </div>
  );
}
