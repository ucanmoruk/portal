"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FolderPlus, PenLine, RotateCw, Search, Trash2, X } from "lucide-react";
import tableStyles from "@/app/styles/table.module.css";
import { formatTarih, PROJE_DURUMLARI, type Proje, type ProjeStats } from "@/lib/projeTypes";
import { errorMessage, projeApi } from "./projeApi";
import { ProjeFormModal, SilModal } from "./ProjeModals";
import { durumTone } from "./durumTone";
import styles from "./projeler.module.css";

type Liste = { data: Proje[]; total: number; page: number; totalPages: number; stats: ProjeStats; kategoriler: string[] };

const BOS_LISTE: Liste = { data: [], total: 0, page: 1, totalPages: 1, stats: { toplam: 0, "Yeni": 0, "Devam Ediyor": 0, "Tamamlandı": 0 }, kategoriler: [] };
const BOS_FILTRE = { search: "", durum: "", kategori: "", baslangic: "", bitis: "" };

export default function ProjelerClient() {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState("");
  const [filtre, setFiltre] = useState(BOS_FILTRE);
  const [sort, setSort] = useState("tarih-desc");
  const [limit, setLimit] = useState(25);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);

  const [liste, setListe] = useState(BOS_LISTE);
  const [yuklenen, setYuklenen] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<{ proje: Proje | null } | null>(null);
  const [silinecek, setSilinecek] = useState<Proje | null>(null);

  const query = new URLSearchParams({ ...filtre, sort, page: String(page), limit: String(limit) }).toString();
  const istek = `${query}#${reload}`;
  const loading = yuklenen !== istek;

  useEffect(() => {
    const timer = setTimeout(() => {
      const search = searchInput.trim();
      setFiltre(f => (f.search === search ? f : { ...f, search }));
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    projeApi<Liste>(`?${query}`, { signal: controller.signal })
      .then(data => { setListe(data); setError(""); })
      .catch(e => { if (!controller.signal.aborted) { setListe(l => ({ ...l, data: [], total: 0, totalPages: 1 })); setError(errorMessage(e)); } })
      .finally(() => { if (!controller.signal.aborted) setYuklenen(`${query}#${reload}`); });
    return () => controller.abort();
  }, [query, reload]);

  function filtrele(next: Partial<typeof BOS_FILTRE>) {
    setFiltre(f => ({ ...f, ...next }));
    setPage(1);
  }

  const yenile = () => setReload(n => n + 1);
  const filtreAktif = Object.values(filtre).some(Boolean);
  const { stats } = liste;
  const ozet = [
    { label: "Toplam proje", durum: "", adet: stats.toplam },
    ...PROJE_DURUMLARI.map(durum => ({ label: durum, durum, adet: stats[durum] })),
  ];

  return (
    <div className={styles.shell}>
      <div className={styles.summary}>
        {ozet.map(item => (
          <button key={item.label} type="button" aria-pressed={filtre.durum === item.durum} className={filtre.durum === item.durum ? styles.summaryActive : ""} onClick={() => filtrele({ durum: item.durum })}>
            <strong>{item.adet}</strong><span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className={styles.card}>
        <div className={tableStyles.toolbar}>
          <div className={tableStyles.toolbarLeft}>
            <div className={tableStyles.searchBox}>
              <Search size={15} className={tableStyles.searchIcon} />
              <input className={tableStyles.searchInput} placeholder="Proje adı, kategori veya no ara..." aria-label="Proje adı, kategori veya no ara" value={searchInput} onChange={e => setSearchInput(e.target.value)} />
              {searchInput && <button type="button" className={tableStyles.searchClear} onClick={() => setSearchInput("")} aria-label="Aramayı temizle"><X size={14} /></button>}
            </div>
            <span className={tableStyles.totalCount}>{liste.total} kayıt</span>
            {filtreAktif && <button type="button" className={tableStyles.filterBadge} onClick={() => { setSearchInput(""); filtrele(BOS_FILTRE); }}>Filtreleri temizle</button>}
          </div>
          <div className={tableStyles.toolbarRight}>
            <button type="button" className={styles.ghostButton} onClick={yenile}><RotateCw size={15} />Yenile</button>
            <button type="button" className={tableStyles.addBtn} onClick={() => setForm({ proje: null })}><FolderPlus size={16} />Yeni ekle</button>
          </div>
        </div>

        <div className={styles.filters}>
          <select className={styles.field} aria-label="Durum" value={filtre.durum} onChange={e => filtrele({ durum: e.target.value })}>
            <option value="">Tüm durumlar</option>
            {PROJE_DURUMLARI.map(durum => <option key={durum}>{durum}</option>)}
          </select>
          <select className={styles.field} aria-label="Kategori" value={filtre.kategori} onChange={e => filtrele({ kategori: e.target.value })}>
            <option value="">Tüm kategoriler</option>
            {liste.kategoriler.map(kategori => <option key={kategori}>{kategori}</option>)}
            {filtre.kategori && !liste.kategoriler.includes(filtre.kategori) && <option>{filtre.kategori}</option>}
          </select>
          <label className={styles.dateFilter}>Başlangıç<input type="date" className={styles.field} value={filtre.baslangic} max={filtre.bitis || undefined} onChange={e => filtrele({ baslangic: e.target.value })} /></label>
          <label className={styles.dateFilter}>Bitiş<input type="date" className={styles.field} value={filtre.bitis} min={filtre.baslangic || undefined} onChange={e => filtrele({ bitis: e.target.value })} /></label>
          <select className={styles.field} aria-label="Sıralama" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}>
            <option value="tarih-desc">Tarihe göre (yeni → eski)</option>
            <option value="tarih-asc">Tarihe göre (eski → yeni)</option>
            <option value="no-desc">Numaraya göre (büyük → küçük)</option>
            <option value="no-asc">Numaraya göre (küçük → büyük)</option>
            <option value="ad-asc">Proje adına göre (A → Z)</option>
            <option value="kategori-asc">Kategoriye göre (A → Z)</option>
          </select>
          <select className={styles.field} aria-label="Sayfa başına kayıt" value={limit} onChange={e => { setLimit(Number(e.target.value)); setPage(1); }}>
            {[10, 25, 50, 100].map(n => <option key={n} value={n}>{n} / sayfa</option>)}
          </select>
        </div>

        <div className={tableStyles.tableCard}>
          {error && <div className={tableStyles.errorBar} role="alert">{error}</div>}
          <div className={tableStyles.tableWrapper} aria-busy={loading}>
            <table className={`${tableStyles.table} ${styles.table}`}>
              <thead><tr><th>No</th><th>Tarih</th><th>Proje Adı</th><th>Kategori</th><th>Durum</th><th aria-label="İşlemler" /></tr></thead>
              <tbody>
                {loading && !liste.data.length ? Array.from({ length: 4 }, (_, i) => (
                  <tr key={i}><td colSpan={6}><div className={tableStyles.skeleton} /></td></tr>
                )) : !liste.data.length ? (
                  <tr><td colSpan={6}><div className={tableStyles.empty}>{error ? "Projeler yüklenemedi. Yenile düğmesiyle tekrar deneyin." : filtreAktif ? "Filtrelere uyan proje bulunamadı." : "Henüz proje yok. \"Yeni ekle\" ile ilk projeyi oluşturun."}</div></td></tr>
                ) : liste.data.map(proje => (
                  <tr key={proje.id}>
                    <td className={tableStyles.tdMono}>{proje.id}</td>
                    <td className={tableStyles.tdMono}>{formatTarih(proje.tarih)}</td>
                    <td className={tableStyles.tdName}>
                      <Link href={`/iletisim/projeler/${proje.id}`} className={styles.projeLink}>{proje.ad}</Link>
                      <span className={styles.subText}>{proje.bolumSayisi ? `${proje.bolumSayisi} bölüm` : "Bölüm eklenmedi"}{proje.olusturanAd && ` · ${proje.olusturanAd}`}</span>
                    </td>
                    <td className={styles.kategori}>{proje.kategori || "-"}</td>
                    <td><span className={`${styles.pill} ${durumTone[proje.durum]}`}>{proje.durum}</span></td>
                    <td>
                      <div className={tableStyles.actionBtns}>
                        <button type="button" className={tableStyles.editBtn} title="Düzenle" aria-label={`${proje.ad} projesini düzenle`} onClick={() => setForm({ proje })}><PenLine size={15} /></button>
                        <button type="button" className={tableStyles.deleteBtn} title="Sil" aria-label={`${proje.ad} projesini sil`} onClick={() => setSilinecek(proje)}><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {liste.totalPages > 1 && (
            <div className={tableStyles.pagination}>
              <button type="button" className={tableStyles.pageBtn} disabled={loading || liste.page <= 1} onClick={() => setPage(liste.page - 1)}>Önceki</button>
              <span className={tableStyles.pageInfo}>{liste.page} / {liste.totalPages}</span>
              <button type="button" className={tableStyles.pageBtn} disabled={loading || liste.page >= liste.totalPages} onClick={() => setPage(liste.page + 1)}>Sonraki</button>
            </div>
          )}
        </div>
      </div>

      {form && <ProjeFormModal proje={form.proje} onClose={() => setForm(null)} onSaved={id => {
        if (form.proje) { setForm(null); yenile(); } else router.push(`/iletisim/projeler/${id}`);
      }} />}
      {silinecek && (
        <SilModal title="Projeyi sil" onClose={() => setSilinecek(null)} onConfirm={async () => {
          await projeApi(`/${silinecek.id}`, { method: "DELETE" });
          setSilinecek(null);
          yenile();
        }}>
          <strong>{silinecek.ad}</strong> projesi, tüm bölümleri, görselleri ve geçmişiyle birlikte kalıcı olarak silinecek. Bu işlem geri alınamaz.
        </SilModal>
      )}
    </div>
  );
}
