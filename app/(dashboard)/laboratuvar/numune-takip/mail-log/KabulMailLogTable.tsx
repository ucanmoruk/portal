"use client";
import { workspaceFetch } from "@/lib/numuneWorkspaceClient";
import { useEffect, useState } from "react";
import styles from "@/app/styles/table.module.css";

type LogRow = { LogID: string; NkrID: number; EvrakNo: string | null; FirmaAdi: string | null; NumuneAdlari: string | null; Alicilar: string; Konu: string | null; Gonderen: string | null; GonderenKullanici: string | null; GonderimTarihi: string | null; Durum: string; Aciklama: string | null };

const fmt = (v: string | null) => { if (!v) return "—"; const m = v.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/); return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : v; };
const color = (d: string) => d === "Başarılı" ? { background: "#34c75918", color: "#248a3d" } : d === "Başarısız" ? { background: "#ff3b3018", color: "#c00" } : { background: "#ff950018", color: "#a55d00" };

export default function KabulMailLogTable() {
  const [rows, setRows] = useState<LogRow[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true); setError("");
      try {
        const res = await workspaceFetch(`/api/numune-kabul/mail-log?${new URLSearchParams({ page: String(page), limit: "25", search, status })}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Loglar yüklenemedi.");
        if (!cancelled) { setRows(json.data || []); setTotal(Number(json.total || 0)); setTotalPages(Number(json.totalPages || 1)); }
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : "Loglar yüklenemedi."); }
      finally { if (!cancelled) setLoading(false); }
    }, search ? 250 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [page, search, status]);

  const field = { border: "1px solid var(--color-border)", borderRadius: 8, padding: "9px 12px", background: "var(--color-surface)", color: "var(--color-text-primary)" };
  return (
    <div className={styles.pageWrapper}>
      <div className={styles.toolbar}><div className={styles.toolbarLeft}>
        <input style={{ ...field, width: "min(420px, 100%)" }} value={search} placeholder="Evrak no, firma, numune veya mail adresi ara…" aria-label="Ara" onChange={e => { setSearch(e.target.value); setPage(1); }} />
        <select style={field} value={status} aria-label="Gönderim durumu" onChange={e => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Tüm durumlar</option><option value="Başarılı">Başarılı</option><option value="Başarısız">Başarısız</option><option value="Gönderiliyor">Gönderiliyor</option>
        </select>
        <span className={styles.totalCount}>{total} e-posta gönderimi</span>
      </div></div>
      {error && <div role="alert" style={{ color: "#c00", padding: 12 }}>{error}</div>}
      <div className={styles.tableWrapper}><table className={styles.table}>
        <thead><tr><th>Tarih</th><th>Evrak No</th><th>Firma</th><th>Alıcılar</th><th>Numuneler</th><th>Gönderen</th><th>Durum</th></tr></thead>
        <tbody>
          {loading ? <tr><td colSpan={7} style={{ textAlign: "center", padding: 28 }}>Yükleniyor…</td></tr>
            : rows.length === 0 ? <tr><td colSpan={7} style={{ textAlign: "center", padding: 28, color: "var(--color-text-secondary)" }}>Henüz numune kabul bilgi maili gönderilmedi.</td></tr>
            : rows.map(r => (
              <tr key={r.LogID}>
                <td style={{ whiteSpace: "nowrap" }}>{fmt(r.GonderimTarihi)}</td>
                <td style={{ fontWeight: 600 }}>{r.EvrakNo || `NKR ${r.NkrID}`}</td>
                <td>{r.FirmaAdi || "—"}</td>
                <td style={{ minWidth: 200, overflowWrap: "anywhere" }}>{r.Alicilar}</td>
                <td style={{ minWidth: 160, fontSize: ".78rem", whiteSpace: "pre-line" }}>{r.NumuneAdlari || "—"}</td>
                <td style={{ fontSize: ".78rem", color: "var(--color-text-secondary)" }}>{r.GonderenKullanici || "—"}<div>{r.Gonderen}</div></td>
                <td><span style={{ ...color(r.Durum), display: "inline-block", padding: "3px 9px", borderRadius: 12, fontSize: ".75rem", fontWeight: 700, whiteSpace: "nowrap" }}>{r.Durum}</span>
                  {r.Aciklama && <div style={{ fontSize: ".72rem", color: "var(--color-text-secondary)", marginTop: 3, maxWidth: 220 }}>{r.Aciklama}</div>}</td>
              </tr>))}
        </tbody>
      </table></div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center", padding: 12 }}>
        <button className={styles.cancelBtn} disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>Önceki</button>
        <span style={{ fontSize: ".8rem" }}>{page} / {totalPages}</span>
        <button className={styles.cancelBtn} disabled={page >= totalPages || loading} onClick={() => setPage(p => p + 1)}>Sonraki</button>
      </div>
    </div>
  );
}
