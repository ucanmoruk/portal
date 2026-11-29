"use client";
import { useEffect, useMemo, useState } from "react";
import styles from "@/app/styles/table.module.css";

type Line = {
  KalemID: number; TeklifID: number; HizmetID: number | null; HizmetAdi: string; Metot: string | null; Akreditasyon: string | null;
  Fiyat: number; Adet: number; Iskonto: number; ParaBirimi: string; PaketAdi: string | null;
  TeklifNo: number; DisTeklifKodu: string | null; RevNo: number; Tarih: string; MusteriID: number; GenelIskonto: number; TeklifDurum: string; Firma: string;
};
type View = "analiz" | "satir";

const DURUMLAR = ["Onaylandı", "Onay Bekleniyor", "Taslak"];
const DURUM_STYLE: Record<string, { bg: string; fg: string }> = {
  "Onaylandı": { bg: "#34c75918", fg: "#248a3d" }, "Onay Bekleniyor": { bg: "#ff950018", fg: "#c06800" }, "Taslak": { bg: "#8e8e9318", fg: "#636366" },
};

const norm = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
/** Satır iskontosu ve teklif genel iskontosu uygulanmış net birim fiyat (teklif çıktısındaki hesapla aynı). */
const net = (l: Line) => l.Fiyat * (1 - l.Iskonto / 100) * (1 - l.GenelIskonto / 100);
const money = (v: number, cur: string) => { try { return new Intl.NumberFormat("tr-TR", { style: "currency", currency: cur, maximumFractionDigits: 2 }).format(v); } catch { return `${v.toFixed(2)} ${cur}`; } };
const date = (v: string) => { const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}.${m[2]}.${m[1]}` : v || "—"; };
const teklifLabel = (l: Line) => `${l.DisTeklifKodu || l.TeklifNo}${l.RevNo ? ` / Rev ${l.RevNo}` : ""}`;

function Badge({ durum }: { durum: string }) {
  const c = DURUM_STYLE[durum] ?? { bg: "#8e8e9318", fg: "#636366" };
  return <span style={{ display: "inline-block", padding: "2px 9px", borderRadius: 10, fontSize: "0.72rem", fontWeight: 600, background: c.bg, color: c.fg, whiteSpace: "nowrap" }}>{durum}</span>;
}

type FirmRow = { key: string; musteriId: number; firma: string; cur: string; teklifSayisi: number; lines: Line[]; last: Line; min: number; max: number };
type Group = { key: string; ad: string; metot: string; lines: Line[]; teklifSayisi: number; firmaSayisi: number; firms: FirmRow[]; priceByCur: { cur: string; min: number; max: number; avg: number }[] };

function buildGroups(lines: Line[]): Group[] {
  const map = new Map<string, Line[]>();
  for (const l of lines) { const key = l.HizmetID ? `h${l.HizmetID}` : `n${norm(l.HizmetAdi)}`; map.set(key, [...(map.get(key) || []), l]); }
  return [...map.entries()].map(([key, ls]) => {
    const names = new Map<string, number>();
    ls.forEach(l => names.set(l.HizmetAdi, (names.get(l.HizmetAdi) || 0) + 1));
    const ad = [...names.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const firmMap = new Map<string, Line[]>();
    ls.forEach(l => { const k = `${l.MusteriID}|${l.ParaBirimi}`; firmMap.set(k, [...(firmMap.get(k) || []), l]); });
    const firms: FirmRow[] = [...firmMap.entries()].map(([k, fl]) => {
      const sorted = [...fl].sort((a, b) => b.Tarih.localeCompare(a.Tarih) || b.TeklifID - a.TeklifID);
      const prices = fl.map(net);
      return { key: k, musteriId: fl[0].MusteriID, firma: fl[0].Firma || "—", cur: fl[0].ParaBirimi, teklifSayisi: new Set(fl.map(x => x.TeklifID)).size, lines: sorted, last: sorted[0], min: Math.min(...prices), max: Math.max(...prices) };
    }).sort((a, b) => b.last.Tarih.localeCompare(a.last.Tarih));
    const curs = [...new Set(ls.map(l => l.ParaBirimi))];
    return {
      key, ad, metot: ls.find(l => l.Metot)?.Metot || "", lines: ls, firms,
      teklifSayisi: new Set(ls.map(l => l.TeklifID)).size, firmaSayisi: new Set(ls.map(l => l.MusteriID)).size,
      priceByCur: curs.map(cur => { const p = ls.filter(l => l.ParaBirimi === cur).map(net); return { cur, min: Math.min(...p), max: Math.max(...p), avg: p.reduce((a, b) => a + b, 0) / p.length }; }),
    };
  }).sort((a, b) => b.teklifSayisi - a.teklifSayisi || a.ad.localeCompare(b.ad, "tr"));
}

export default function TeklifAnalizClient() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [durum, setDurum] = useState("");
  const [tumRev, setTumRev] = useState(false);
  const [view, setView] = useState<View>("analiz");
  const [lines, setLines] = useState<Line[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 250); return () => clearTimeout(t); }, [search]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true); setError("");
      fetch(`/api/teklif-analiz?${new URLSearchParams({ search: query, durum, tumRev: tumRev ? "1" : "0" })}`, { signal: controller.signal, cache: "no-store" })
        .then(async res => { const json = await res.json(); if (!res.ok) throw new Error(json.error || "Yüklenemedi"); return json; })
        .then(json => { setLines(json.data || []); setTruncated(Boolean(json.truncated)); setOpen(new Set()); })
        .catch(e => { if (e.name !== "AbortError") setError(e.message || "Yüklenemedi"); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, durum, tumRev]);

  const groups = useMemo(() => buildGroups(lines), [lines]);
  const toggle = (key: string) => setOpen(cur => { const next = new Set(cur); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const expandedAll = query !== "" && groups.length > 0 && groups.length <= 3; // dar aramada doğrudan firma kırılımını aç

  const field = { border: "1px solid var(--color-border)", borderRadius: 8, padding: "9px 12px", background: "var(--color-surface)", color: "var(--color-text-primary)", fontFamily: "inherit", fontSize: "0.85rem" } as const;
  const tab = (active: boolean) => ({ padding: "7px 14px", border: "1px solid var(--color-border)", borderRadius: 8, background: active ? "var(--color-accent)" : "var(--color-surface)", color: active ? "#fff" : "var(--color-text-primary)", cursor: "pointer", fontSize: "0.8rem", fontWeight: 600 }) as const;
  const th = { textAlign: "left", padding: "8px 10px", fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-tertiary)", fontWeight: 600, borderBottom: "1px solid var(--color-border-light)", whiteSpace: "nowrap" } as const;
  const td = { padding: "8px 10px", fontSize: "0.82rem", borderBottom: "1px solid var(--color-border-light)", verticalAlign: "top" } as const;

  return (
    <div className={styles.pageWrapper}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft} style={{ flexWrap: "wrap", gap: 8 }}>
          <input style={{ ...field, width: "min(440px, 100%)" }} value={search} onChange={e => setSearch(e.target.value)} aria-label="Analiz, firma veya teklif ara"
            placeholder="Analiz, metot, firma veya teklif no ara… (örn. challenge test)" />
          <select style={field} value={durum} onChange={e => setDurum(e.target.value)} aria-label="Teklif durumu">
            <option value="">Tüm durumlar</option>{DURUMLAR.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.8rem" }}>
            <input type="checkbox" checked={tumRev} onChange={e => setTumRev(e.target.checked)} />Tüm revizyonları göster
          </label>
          <span className={styles.totalCount}>{loading ? "Yükleniyor…" : `${groups.length} analiz · ${lines.length} teklif satırı`}</span>
        </div>
        <div className={styles.toolbarRight} style={{ display: "flex", gap: 6 }}>
          <button type="button" style={tab(view === "analiz")} aria-pressed={view === "analiz"} onClick={() => setView("analiz")}>Analiz bazlı</button>
          <button type="button" style={tab(view === "satir")} aria-pressed={view === "satir"} onClick={() => setView("satir")}>Tüm satırlar</button>
        </div>
      </div>

      {error && <div role="alert" style={{ color: "#c00", padding: 12 }}>{error}</div>}
      {truncated && <div role="status" style={{ padding: 10, fontSize: "0.8rem", color: "#9a6700" }}>Sonuç çok fazla; ilk 5000 satır gösteriliyor. Aramayı daraltın.</div>}

      {view === "analiz" ? (
        <div style={{ display: "grid", gap: 10, padding: "4px 0" }}>
          {!loading && groups.length === 0 && <div style={{ textAlign: "center", padding: 32, color: "var(--color-text-secondary)" }}>{query ? "Aramanızla eşleşen teklif hizmeti bulunamadı." : "Henüz teklif hizmeti yok."}</div>}
          {groups.map(g => {
            const isOpen = expandedAll || open.has(g.key);
            return (
              <section key={g.key} style={{ border: "1px solid var(--color-border)", borderRadius: 10, background: "var(--color-surface)", overflow: "hidden" }}>
                <button type="button" onClick={() => toggle(g.key)} aria-expanded={isOpen}
                  style={{ display: "flex", width: "100%", gap: 12, alignItems: "center", justifyContent: "space-between", textAlign: "left", padding: "12px 14px", border: "none", background: "transparent", cursor: "pointer", color: "inherit", fontFamily: "inherit" }}>
                  <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
                    <strong style={{ fontSize: "0.92rem" }}>{g.ad}</strong>
                    <span style={{ fontSize: "0.76rem", color: "var(--color-text-secondary)" }}>{g.metot || "Metot belirtilmemiş"} · {g.teklifSayisi} teklifte, {g.firmaSayisi} firmaya verildi</span>
                  </span>
                  <span style={{ display: "grid", gap: 2, justifyItems: "end", fontSize: "0.8rem", flexShrink: 0 }}>
                    {g.priceByCur.map(p => <span key={p.cur}><strong>{p.min === p.max ? money(p.min, p.cur) : `${money(p.min, p.cur)} – ${money(p.max, p.cur)}`}</strong>{g.lines.length > 1 && p.min !== p.max ? <span style={{ color: "var(--color-text-tertiary)" }}> · ort. {money(p.avg, p.cur)}</span> : null}</span>)}
                  </span>
                </button>
                {isOpen && (
                  <div style={{ borderTop: "1px solid var(--color-border-light)", overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead><tr><th style={th}>Firma</th><th style={th}>Son teklif</th><th style={th}>Tarih</th><th style={{ ...th, textAlign: "right" }}>Son net birim fiyat</th><th style={{ ...th, textAlign: "right" }}>Fiyat aralığı</th><th style={th}>Adet</th><th style={th}>Teklif sayısı</th><th style={th}>Durum</th></tr></thead>
                      <tbody>
                        {g.firms.map(f => (
                          <tr key={f.key}>
                            <td style={{ ...td, fontWeight: 600 }}>{f.firma}</td>
                            <td style={td}>{teklifLabel(f.last)}</td>
                            <td style={{ ...td, whiteSpace: "nowrap" }}>{date(f.last.Tarih)}</td>
                            <td style={{ ...td, textAlign: "right", fontWeight: 600, whiteSpace: "nowrap" }}>{money(net(f.last), f.cur)}</td>
                            <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap", color: "var(--color-text-secondary)" }}>{f.min === f.max ? "—" : `${money(f.min, f.cur)} – ${money(f.max, f.cur)}`}</td>
                            <td style={td}>{f.last.Adet}</td>
                            <td style={td}>{f.teklifSayisi}</td>
                            <td style={td}><Badge durum={f.last.TeklifDurum} /></td>
                          </tr>))}
                      </tbody>
                    </table>
                  </div>)}
              </section>);
          })}
        </div>
      ) : (
        <div className={styles.tableWrapper} style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>{["Tarih", "Teklif", "Firma", "Hizmet", "Metot", "Akr.", "Adet", "Liste fiyatı", "İskonto", "Net birim fiyat", "Durum"].map((h, i) => <th key={h} style={{ ...th, textAlign: i === 7 || i === 9 ? "right" : "left" }}>{h}</th>)}</tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={11} style={{ ...td, textAlign: "center", padding: 28 }}>Yükleniyor…</td></tr>
                : lines.length === 0 ? <tr><td colSpan={11} style={{ ...td, textAlign: "center", padding: 28, color: "var(--color-text-secondary)" }}>Eşleşen teklif satırı yok.</td></tr>
                : lines.map(l => (
                  <tr key={l.KalemID}>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{date(l.Tarih)}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}><a href={`/teklif-print/${l.TeklifID}`} target="_blank" rel="noopener noreferrer" style={{ color: "var(--color-accent)" }}>{teklifLabel(l)}</a></td>
                    <td style={{ ...td, fontWeight: 600 }}>{l.Firma || "—"}</td>
                    <td style={td}>{l.HizmetAdi}{l.PaketAdi ? <div style={{ fontSize: "0.72rem", color: "var(--color-text-tertiary)" }}>Paket: {l.PaketAdi}</div> : null}</td>
                    <td style={{ ...td, color: "var(--color-text-secondary)" }}>{l.Metot || "—"}</td>
                    <td style={td}>{l.Akreditasyon || "—"}</td>
                    <td style={td}>{l.Adet}</td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>{money(l.Fiyat, l.ParaBirimi)}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{l.Iskonto || l.GenelIskonto ? `${[l.Iskonto && `%${l.Iskonto}`, l.GenelIskonto && `genel %${l.GenelIskonto}`].filter(Boolean).join(" + ")}` : "—"}</td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 600, whiteSpace: "nowrap" }}>{money(net(l), l.ParaBirimi)}</td>
                    <td style={td}><Badge durum={l.TeklifDurum} /></td>
                  </tr>))}
            </tbody>
          </table>
        </div>
      )}
      <p style={{ fontSize: "0.72rem", color: "var(--color-text-tertiary)", padding: "10px 2px" }}>Net birim fiyat = liste fiyatı, satır iskontosu ve teklifin genel iskontosu uygulandıktan sonraki KDV hariç birim fiyattır. Pasif (silinmiş) teklifler listelenmez; varsayılan olarak yalnızca son revizyon gösterilir.</p>
    </div>
  );
}
