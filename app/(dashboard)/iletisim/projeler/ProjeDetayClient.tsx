"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, FileText, PenLine, Plus } from "lucide-react";
import tableStyles from "@/app/styles/table.module.css";
import { formatTarih, PROJE_DURUMLARI, type ProjeBolum, type ProjeDetay, type ProjeDurum, type ProjeGecmis, type ProjeKatki } from "@/lib/projeTypes";
import { errorMessage, projeApi } from "./projeApi";
import { ProjeFormModal, SilModal } from "./ProjeModals";
import BolumKarti from "./BolumKarti";
import ProjeGecmisi, { type GecmisFiltre } from "./ProjeGecmisi";
import { durumTone } from "./durumTone";
import styles from "./projeler.module.css";

export default function ProjeDetayClient({ projeId }: { projeId: number }) {
  const [proje, setProje] = useState<ProjeDetay | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [yeniBolum, setYeniBolum] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [silinecek, setSilinecek] = useState<ProjeBolum | null>(null);
  const [sekme, setSekme] = useState<"bolumler" | "gecmis">("bolumler");
  const [filtre, setFiltre] = useState<GecmisFiltre>({ kullanici: "", bolum: 0 });
  const [katkilar, setKatkilar] = useState<ProjeKatki[]>([]);
  // Her kayıttan sonra artırılır; katkı sayıları ve geçmiş yeniden okunur.
  const [gecmisNo, setGecmisNo] = useState(0);
  const dirty = useRef(new Set<number>());

  const load = useCallback(() => projeApi<{ data: ProjeDetay }>(`/${projeId}`)
    .then(({ data }) => { setProje(data); setError(""); })
    .catch(e => setError(errorMessage(e))), [projeId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    projeApi<ProjeGecmis>(`/${projeId}/gecmis?limit=1`, { signal: controller.signal })
      .then(data => setKatkilar(data.katkilar))
      .catch(() => { /* Katkı özeti okunamazsa proje yine de kullanılabilir. */ });
    return () => controller.abort();
  }, [projeId, gecmisNo]);

  const gecmisYenile = () => setGecmisNo(n => n + 1);
  const gecmisAc = (next: Partial<GecmisFiltre>) => { setFiltre({ kullanici: "", bolum: 0, ...next }); setSekme("gecmis"); };

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty.current.size) event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const markDirty = (key: number, value: boolean) => { if (value) dirty.current.add(key); else dirty.current.delete(key); };
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  function addSection() {
    setSekme("bolumler");
    setYeniBolum(true);
    requestAnimationFrame(() => scrollTo("yeni-bolum"));
  }

  /** İşlemi uygular; başarısız olursa hatayı gösterip sunucudaki hâli geri yükler. */
  async function guncelle(next: ProjeDetay, istek: () => Promise<unknown>) {
    setProje(next);
    setBusy(true);
    setError("");
    try {
      await istek();
      gecmisYenile();
    } catch (e) {
      const message = errorMessage(e);
      await load();
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  function changeDurum(durum: ProjeDurum) {
    if (!proje) return;
    void guncelle({ ...proje, durum }, () => projeApi(`/${projeId}`, { method: "PUT", json: { ad: proje.ad, kategori: proje.kategori, tarih: proje.tarih, durum } }));
  }

  function move(index: number, yon: -1 | 1) {
    if (!proje) return;
    const bolumler = [...proje.bolumler];
    [bolumler[index], bolumler[index + yon]] = [bolumler[index + yon], bolumler[index]];
    void guncelle({ ...proje, bolumler }, () => projeApi(`/${projeId}/bolumler`, { method: "PATCH", json: { ids: bolumler.map(b => b.id) } }));
  }

  const backLink = (
    <Link href="/iletisim/projeler" className={styles.backLink} onClick={event => {
      // Next.js istemci geçişi beforeunload'u tetiklemez; burada uyar.
      if (dirty.current.size && !window.confirm("Kaydedilmemiş değişiklikleriniz var. Listeye dönmek istiyor musunuz?")) event.preventDefault();
    }}><ArrowLeft size={15} />Projeler</Link>
  );

  if (!proje) {
    return (
      <div className={styles.detail}>
        <div className={styles.detailHeader}><div>{backLink}{error ? <div className={tableStyles.formError} role="alert">{error}</div> : <p className={styles.subText} role="status">Proje yükleniyor…</p>}</div></div>
      </div>
    );
  }

  return (
    <div className={styles.detail}>
      <div className={styles.detailHeader}>
        <div>
          {backLink}
          <h1>{proje.ad}</h1>
          <div className={styles.meta}>
            <span>No: <strong>{proje.id}</strong></span>
            <span>Tarih: <strong>{formatTarih(proje.tarih)}</strong></span>
            {proje.kategori && <span>Kategori: <strong>{proje.kategori}</strong></span>}
            {proje.olusturanAd && <span>Oluşturan: <strong>{proje.olusturanAd}</strong></span>}
            <select aria-label="Proje durumu" className={`${styles.pill} ${styles.durumSelect} ${durumTone[proje.durum]}`} disabled={busy} value={proje.durum} onChange={e => changeDurum(e.target.value as ProjeDurum)}>
              {PROJE_DURUMLARI.map(durum => <option key={durum}>{durum}</option>)}
            </select>
          </div>
          {katkilar.length > 0 && (
            <div className={styles.katkilar}>
              <span>Katkıda bulunanlar:</span>
              {katkilar.map(katki => <button key={katki.ad} type="button" title={`${katki.ad} katkılarını göster`} onClick={() => gecmisAc({ kullanici: katki.ad })}>{katki.ad} <b>{katki.adet}</b></button>)}
            </div>
          )}
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} onClick={() => setFormOpen(true)}><PenLine size={15} />Bilgileri düzenle</button>
          <button type="button" className={tableStyles.addBtn} disabled={yeniBolum} onClick={addSection}><Plus size={16} />Yeni bölüm ekle</button>
        </div>
      </div>
      {error && <div className={tableStyles.errorBar} role="alert">{error}</div>}

      <div className={styles.tabs} role="tablist" aria-label="Proje görünümü">
        <button type="button" role="tab" aria-selected={sekme === "bolumler"} onClick={() => setSekme("bolumler")}>Bölümler</button>
        <button type="button" role="tab" aria-selected={sekme === "gecmis"} onClick={() => gecmisAc({})}>Geçmiş</button>
      </div>

      {sekme === "gecmis" && <ProjeGecmisi projeId={projeId} bolumler={proje.bolumler} katkilar={katkilar} filtre={filtre} reload={gecmisNo} onFiltre={setFiltre}
        onRestored={() => { void load(); gecmisYenile(); }} />}
      {/* Açık düzenlemeler kaybolmasın diye bölümler gizlenir, kaldırılmaz. */}
      <div className={styles.detailBody} style={sekme === "bolumler" ? undefined : { display: "none" }}>
        <nav className={styles.sideNav} aria-label="Bölümler">
          <span>Bölümler</span>
          {proje.bolumler.length === 0 && !yeniBolum && <em>Henüz bölüm yok</em>}
          {proje.bolumler.map(bolum => <button key={bolum.id} type="button" onClick={() => scrollTo(`bolum-${bolum.id}`)}>{bolum.baslik}</button>)}
          {yeniBolum && <button type="button" onClick={() => scrollTo("yeni-bolum")}>Yeni bölüm…</button>}
        </nav>
        <div className={styles.sections}>
          {proje.bolumler.map((bolum, index) => (
            <BolumKarti key={bolum.id} projeId={projeId} bolum={bolum} ilk={index === 0} son={index === proje.bolumler.length - 1} siralaniyor={busy}
              onDirty={value => markDirty(bolum.id, value)}
              onSaved={saved => { setProje(p => p && { ...p, bolumler: p.bolumler.map(b => (b.id === saved.id ? saved : b)) }); gecmisYenile(); }}
              onHistory={() => gecmisAc({ bolum: bolum.id })}
              onMove={yon => move(index, yon)}
              onDelete={() => setSilinecek(bolum)} />
          ))}
          {yeniBolum ? (
            <BolumKarti projeId={projeId} bolum={null}
              onDirty={value => markDirty(0, value)}
              onDiscard={() => setYeniBolum(false)}
              onSaved={saved => { setYeniBolum(false); setProje(p => p && { ...p, bolumler: [...p.bolumler, saved] }); gecmisYenile(); }} />
          ) : proje.bolumler.length === 0 ? (
            <div className={styles.emptyState}>
              <FileText size={26} />
              <strong>Bu projede henüz bölüm yok</strong>
              <span>Bölüm ekleyip metin, link, görsel ve tablo yazabilirsiniz.</span>
              <button type="button" className={tableStyles.addBtn} onClick={addSection}><Plus size={16} />Yeni bölüm ekle</button>
            </div>
          ) : (
            <button type="button" className={styles.addSection} onClick={addSection}><Plus size={16} />Yeni bölüm ekle</button>
          )}
        </div>
      </div>

      {formOpen && <ProjeFormModal proje={proje} onClose={() => setFormOpen(false)} onSaved={() => { setFormOpen(false); void load(); gecmisYenile(); }} />}
      {silinecek && (
        <SilModal title="Bölümü sil" onClose={() => setSilinecek(null)} onConfirm={async () => {
          await projeApi(`/${projeId}/bolumler/${silinecek.id}`, { method: "DELETE" });
          setProje(p => p && { ...p, bolumler: p.bolumler.filter(b => b.id !== silinecek.id) });
          setSilinecek(null);
          gecmisYenile();
        }}>
          <strong>{silinecek.baslik}</strong> bölümü projeden kaldırılacak. Gerekirse Geçmiş sekmesinden geri yükleyebilirsiniz.
        </SilModal>
      )}
    </div>
  );
}
