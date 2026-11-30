"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "@/app/styles/table.module.css";

export type PurchaseMatch = { id: number; talepNo: string; firmaAdi: string; durum: string };

export default function OrderPurchaseMatch({ orderId, series, purchase, onSaved }: {
  orderId: number; series: string; purchase: PurchaseMatch | null; onSaved: () => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(purchase ? String(purchase.id) : "");
  const [chosen, setChosen] = useState(purchase);
  const [options, setOptions] = useState<PurchaseMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        // Seri filtresi ve sunucudaki firma yetkileri birlikte uygulanır.
        const params = new URLSearchParams({ seri: series, search, limit: "100", satinAlma: "1" });
        const response = await fetch(`/api/kys/talepler?${params}`, { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Satın almalar alınamadı.");
        if (!controller.signal.aborted) setOptions(data.data.filter((row: PurchaseMatch & { talepTuru: string }) => row.talepTuru !== "Sipariş" && !["İptal", "Silindi"].includes(row.durum)));
      } catch (cause) {
        if (!controller.signal.aborted) { setOptions([]); setError(cause instanceof Error ? cause.message : "Satın almalar alınamadı."); }
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [series, search]);

  async function save() {
    if (saving) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/kys/talepler/${orderId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ islem: "siparis-satin-alma", satinAlmaId: selected ? Number(selected) : null }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Eşleştirme kaydedilemedi.");
      await onSaved();
      setNotice(selected ? "Satın alma eşleştirmesi kaydedildi." : "Eşleştirme kaldırıldı.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Eşleştirme kaydedilemedi."); }
    finally { setSaving(false); }
  }

  const choices = chosen && !options.some(row => row.id === chosen.id) ? [chosen, ...options] : options;
  return <section className={styles.tableCard} style={{ padding: 16 }} aria-labelledby="order-purchase-title">
    <h2 id="order-purchase-title" style={{ fontSize: "1rem", marginBottom: 12 }}>Satın alma eşleştirmesi</h2>
    {purchase && <p>Bağlı satın alma: <Link href={`/laboratuvar/kys/talep-listesi/${purchase.id}`}>{purchase.talepNo} · {purchase.firmaAdi}</Link> ({purchase.durum})</p>}
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
      <label className={styles.formGroup}>Satın alma ara
        <input value={search} disabled={saving} onChange={event => setSearch(event.target.value)} placeholder="Talep no veya firma adı" />
      </label>
      <label className={styles.formGroup} style={{ flex: "1 1 280px" }}>Satın alma talebi
        <select value={selected} disabled={saving || loading} onChange={event => { setSelected(event.target.value); setChosen(choices.find(row => String(row.id) === event.target.value) ?? null); setNotice(""); }}>
          <option value="">Eşleştirme yok</option>
          {choices.map(row => <option key={row.id} value={row.id}>{row.talepNo} · {row.firmaAdi} · {row.durum}</option>)}
        </select>
      </label>
      <button type="button" className={styles.addBtn} disabled={saving || loading || selected === (purchase ? String(purchase.id) : "")} onClick={() => void save()}>{saving ? "Kaydediliyor…" : "Eşleştirmeyi kaydet"}</button>
    </div>
    {loading && <p role="status">Satın almalar aranıyor…</p>}
    {!loading && !options.length && <p>Aramaya uygun satın alma bulunamadı.</p>}
    {error && <p role="alert" className={styles.errorBanner}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
