"use client";
import RaporIslemleri from "../RaporIslemleri";
import { useNumuneWorkspace } from "@/lib/numuneWorkspaceClient";
import { workspaceFetch } from "@/lib/numuneWorkspaceClient";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "@/app/styles/table.module.css";
import nf from "./numune-form.module.css";
import Tab1Bilgiler from "./Tab1Bilgiler";
import Tab2Hizmetler from "./Tab2Hizmetler";
import Tab4Gecmis from "./Tab4Gecmis";
import type { LookupData, NkrFormData, HizmetRow } from "./numuneFormTypes";
import { emptyForm, emptyRaporMetinleri } from "./numuneFormTypes";
import { fotoItemsFromApi, syncFotolar } from "@/lib/numuneFotoClient";

const TABS = ["Numune bilgileri", "Hizmetler", "Ürün geçmişi"] as const;

function dat(v: unknown): string {
  if (v == null || v === "") return "";
  const s = String(v);
  return s.includes("T") ? s.split("T")[0]! : s.slice(0, 10);
}

function d(v: unknown): string {
  return v == null ? "" : String(v);
}

function di(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// UretimTarihi / SKT serbest TEXT alandır (DB: nvarchar(20)). Kullanıcının yazdığı
// değer olduğu gibi gönderilir — "2026-30", "Q4-2026", "Mar/2026" hepsi kabul edilir.
// Boş string null'a çevrilir, başka normalizasyon yapılmaz.
function passthroughText(v: string): string | null {
  return v && v.trim() ? v.trim() : null;
}

function mapApiToForm(
  nkr: Record<string, unknown>,
  detay: Record<string, unknown> | null,
  fotolar: { sira: number; url: string }[] | null,
  raporMetinleri?: Record<string, string> | null,
): NkrFormData {
  return {
    Tarih: dat(nkr.Tarih),
    Barkod: d(nkr.Barkod),
    Teklif_No: d(nkr.Teklif_No),
    Talep_No: d(nkr.Talep_No),
    Evrak_No: d(nkr.Evrak_No),
    RaporNo: d(nkr.RaporNo),
    Revno: d(nkr.Revno) || "0",
    Grup: d(nkr.Grup),
    Tur: d(nkr.Tur),
    Karar: d(nkr.Karar),
    Dil: d(nkr.Dil),
    Firma_ID: di(nkr.Firma_ID),
    FirmaAd: d(nkr.FirmaAd),
    ProjeID: detay ? di(detay.ProjeID) : null,
    ProjeAd: detay ? d(detay.ProjeAd) : "",
    Numune_Adi: d(nkr.Numune_Adi),
    Numune_Adi_En: d(nkr.Numune_Adi_En),
    Miktar: detay && detay.Miktar != null ? String(detay.Miktar) : "",
    Birim: detay ? d(detay.Birim) : "",
    TesteMiktar: nkr.TesteMiktar != null ? String(nkr.TesteMiktar) : "",
    TesteMiktarBirim: d(nkr.TesteMiktarBirim),
    SeriNo: detay ? d(detay.SeriNo) : "",
    UretimTarihi: detay ? dat(detay.UretimTarihi) : "",
    SKT: detay ? dat(detay.SKT) : "",
    Aciklama: d(nkr.Aciklama),
    Urun_Tipi: d(nkr.Urun_Tipi),
    UGDTip_Kategori: d(nkr.UGDTip_Kategori),
    UGDTip_ID: di(nkr.UGDTip_ID),
    Hedef_Grup: d(nkr.Hedef_Grup) || "Yetişkinler",
    Fotolar: { items: fotoItemsFromApi(fotolar), removed: [] },
    RaporMetinleri: { ...emptyRaporMetinleri(), ...(raporMetinleri || {}) },
  };
}

function mapHizmetler(rows: Record<string, unknown>[]): HizmetRow[] {
  return rows.map((h, i) => ({
    key: `x-${h.ID ?? i}`,
    ID: h.ID != null && h.ID !== "" ? Number(h.ID) : undefined,
    AnalizID: Number(h.AnalizID),
    Termin: h.Termin ? dat(h.Termin) : "",
    x3ID: h.x3ID != null && h.x3ID !== "" ? Number(h.x3ID) : null,
    Kod: d(h.Kod),
    Ad: d(h.Ad),
    Metot: d(h.Metot),
    Sure: h.Sure != null && h.Sure !== "" ? Number(h.Sure) : null,
    Limit: d(h.Limit) || undefined,
    Birim: d(h.Birim) || undefined,
    LimitEn: d(h.LimitEn) || undefined,
    BirimEn: d(h.BirimEn) || undefined,
    LOQ: d(h.LOQ) || undefined,
    LOQEn: d(h.LOQEn) || undefined,
  }));
}

export default function NumuneFormClient({ recordId }: { recordId?: string }) {
  const { basePath, groups: allowedGroups } = useNumuneWorkspace();
  const router = useRouter();
  const [tab, setTab]       = useState(0);
  const [lookup, setLookup] = useState<LookupData>({ grupTurleri: [], rUGDTipler: [], paketler: [] });
  const [form, setForm]     = useState<NkrFormData>(() => ({ ...emptyForm(), Grup: allowedGroups[0] }));
  const [hizmetler, setHizmetler] = useState<HizmetRow[]>([]);
  const [loadingNos, setLoadingNos] = useState(false);
  const [loadErr, setLoadErr]       = useState("");
  const [saving, setSaving]         = useState(false);
  const [saveErr, setSaveErr]       = useState("");
  const [editLock, setEditLock] = useState<{ locked: boolean; durum: string | null; raporFormati: string | null; disRaporKodu?: string | null }>({
    locked: false,
    durum: null,
    raporFormati: null,
  });
  const [revisionFormat, setRevisionFormat] = useState<string | null>(null);
  const savingRef = useRef(false);
  // Yeni kayıtta ilk kaydet sonrası tab kilidi kalkar
  const [tab1Saved, setTab1Saved]   = useState(false);
  const [createdId, setCreatedId]   = useState<number | null>(null);

  const effectiveId: number | null = recordId ? parseInt(recordId, 10) : createdId;
  const isEdit    = !!effectiveId;
  const tabsUnlocked = isEdit || tab1Saved;

  useEffect(() => {
    workspaceFetch("/api/numune-form/lookup")
      .then(r => r.json())
      .then((data: LookupData) => {
        if (data.grupTurleri) setLookup(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!recordId) return;
    let cancelled = false;
    setLoadErr("");
    workspaceFetch(`/api/numune-form/${recordId}`)
      .then(r => r.json())
      .then(data => {
        if (cancelled) return;
        if (!data.nkr) {
          setLoadErr(data.error || "Kayıt bulunamadı");
          return;
        }
        setForm(mapApiToForm(data.nkr, data.detay, data.fotolar ?? (data.fotoPath ? [{ sira: 1, url: data.fotoPath }] : null), data.raporMetinleri ?? null));
        setHizmetler(mapHizmetler(data.hizmetler || []));
        setEditLock(data.editLock || { locked: false, durum: null, raporFormati: null });
      })
      .catch(() => { if (!cancelled) setLoadErr("Yüklenemedi"); });
    return () => { cancelled = true; };
  }, [recordId]);

  useEffect(() => {
    if (isEdit || !form.Grup) return;
    let cancelled = false;
    (async () => {
      setLoadingNos(true);
      try {
        const r = await workspaceFetch(`/api/numune-form/next-no?grup=${encodeURIComponent(form.Grup)}`);
        const j = await r.json();
        if (cancelled || !r.ok) return;
        setForm(f => ({ ...f, Evrak_No: j.evrakNo, RaporNo: j.raporNo }));
      } finally {
        if (!cancelled) setLoadingNos(false);
      }
    })();
    return () => { cancelled = true; };
  }, [form.Grup, isEdit]);

  const patchForm = useCallback((u: Partial<NkrFormData>) => {
    setForm(f => ({ ...f, ...u }));
  }, []);

  const buildPayload = () => ({
    nkr: {
      Tarih: form.Tarih || null,
      Barkod: form.Barkod || null,
      Teklif_No: form.Teklif_No || null,
      Talep_No: form.Talep_No || null,
      Evrak_No: form.Evrak_No.trim(),
      RaporNo: form.RaporNo.trim(),
      Revno: form.Revno,
      Grup: form.Grup || null,
      Tur: form.Tur || null,
      Karar: form.Karar || null,
      Dil: form.Dil || null,
      Firma_ID: form.Firma_ID,
      Aciklama: form.Aciklama || null,
      Numune_Adi: form.Numune_Adi.trim(),
      Numune_Adi_En: form.Numune_Adi_En || null,
      Urun_Tipi: form.Urun_Tipi || null,
      UGDTip_ID: form.UGDTip_ID,
      Hedef_Grup: form.Hedef_Grup || null,
      TesteMiktar: form.TesteMiktar || null,
      TesteMiktarBirim: form.TesteMiktarBirim || null,
    },
    detay: {
      ProjeID: form.ProjeID,
      Miktar: form.Miktar || null,
      Birim: form.Birim || null,
      SeriNo: form.SeriNo || null,
      UretimTarihi: passthroughText(form.UretimTarihi),
      SKT: passthroughText(form.SKT),
    },
    hizmetler: hizmetler.map(({ ID, AnalizID, Termin, x3ID, Limit, Birim, LimitEn, BirimEn, LOQ, LOQEn }) => ({
      ID,
      AnalizID,
      Termin: Termin || null,
      x3ID,
      Limit: Limit || null,
      Birim: Birim || null,
      LimitEn: LimitEn || null,
      BirimEn: BirimEn || null,
      LOQ: LOQ || null,
      LOQEn: LOQEn || null,
    })),
    formul: [],
    raporMetinleri: form.RaporMetinleri,
  });

  const handleSave = async () => {
    if (savingRef.current) return;
    setSaveErr("");
    if (editLock.locked) {
      setSaveErr("Bu numune onaylı/yayınlanmış rapora bağlı olduğu için pasif. Düzeltmeye Aç veya Revizyon Yap işlemini seçin.");
      return;
    }
    if (!form.Evrak_No.trim() || !form.RaporNo.trim() || !form.Numune_Adi.trim()) {
      setSaveErr("Evrak No, Rapor No ve Numune Adı zorunludur.");
      setTab(0);
      return;
    }
    const body = buildPayload();
    savingRef.current = true;
    setSaving(true);
    try {
      if (isEdit) {
        const res = await workspaceFetch(`/api/numune-form/${effectiveId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Güncellenemedi");
        if (form.Fotolar.removed.length || form.Fotolar.items.some(i => i.file)) {
          const synced = await syncFotolar(effectiveId!, form.Fotolar);
          setForm(f => ({ ...f, Fotolar: synced }));
        }
        router.refresh();
        // Yeni kayıt akışında (URL'deki ID değil, createdId varsa) PUT sonrası "ekle?" sor
        if (!recordId && createdId) {
          const addMore = window.confirm(
            "Kayıt güncellendi. Aynı evrak ve firma bilgileriyle yeni ürün (yeni rapor no) eklemek ister misiniz?"
          );
          if (addMore) {
            const nr = await workspaceFetch(`/api/numune-form/next-no?grup=${encodeURIComponent(form.Grup || "Özel")}`);
            const j = await nr.json();
            setForm(f => ({
              ...emptyForm(),
              Tarih: f.Tarih,
              Teklif_No: f.Teklif_No,
              Talep_No: f.Talep_No,
              Evrak_No: f.Evrak_No,
              RaporNo: nr.ok ? j.raporNo : "",
              Revno: "0",
              Grup: f.Grup,
              Tur: f.Tur,
              Karar: f.Karar,
              Dil: f.Dil,
              Firma_ID: f.Firma_ID,
              FirmaAd: f.FirmaAd,
              ProjeID: f.ProjeID,
              ProjeAd: f.ProjeAd,
              Barkod: f.Barkod,
              Hedef_Grup: f.Hedef_Grup,
            }));
            setHizmetler([]);
            setCreatedId(null);
            setTab1Saved(false);
            setTab(0);
            window.history.replaceState(null, "", `${basePath}/numune-form`);
          }
        }
      } else {
        const res = await workspaceFetch("/api/numune-form", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Kaydedilemedi");
        const newId = data.id as number;
        if (form.Fotolar.removed.length || form.Fotolar.items.some(i => i.file)) {
          const synced = await syncFotolar(newId, form.Fotolar);
          setForm(f => ({ ...f, Fotolar: synced }));
        }
        // Numune bilgileri kaydedildi; URL'yi güncelle ve Hizmetler sekmesine geç
        setCreatedId(newId);
        setTab1Saved(true);
        window.history.replaceState(null, "", `${basePath}/numune-form/${newId}`);
        setTab(1); // Hizmetler sekmesine otomatik geç
      }
    } catch (e: unknown) {
      setSaveErr(e instanceof Error ? e.message : "Hata");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (loadErr) {
    return (
      <div className={styles.page}>
        <div className={nf.err}>{loadErr}</div>
        <Link href={`${basePath}/numune-takip`} className={nf.backLink}>← Numune kabul listesine dön</Link>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={nf.toolbar}>
        <div className={nf.titleBlock}>
          <h1>{isEdit ? `Numune — ${form.RaporNo || recordId}` : "Yeni numune"}</h1>
          <p>Detaylı kayıt — sekmeler arasında gezinin; kayıt için alttaki Kaydet’i kullanın.</p>
        </div>
        <div className={nf.actions}>
          <Link href={`${basePath}/numune-takip`} className={nf.backLink}>← Listeye dön</Link>
        </div>
      </div>

      {saveErr && <div className={nf.err}>{saveErr}</div>}
      {editLock.locked && (
        <div className={nf.lockedNotice}>
          {effectiveId && editLock.raporFormati && (
            <RaporIslemleri
              id={effectiveId}
              format={editLock.raporFormati}
              code={editLock.disRaporKodu || form.RaporNo || String(effectiveId)}
              rev={form.Revno}
              preview
              onDone={(mode, newRev) => {
                if (mode === "revision") {
                  setRevisionFormat(editLock.raporFormati);
                  setForm(f => ({ ...f, Revno: String(newRev) }));
                } else {
                  setRevisionFormat(null);
                }
                setEditLock({ locked: false, durum: null, raporFormati: null });
                setSaveErr(mode === "revision"
                  ? "Rapor revize edildi ve numune düzenlemeye açıldı."
                  : "Numune düzeltmeye açıldı. Rapor yeniden onay bekliyor.");
                router.refresh();
              }}
            />
          )}
          Bu numune {editLock.raporFormati ? <strong>{editLock.raporFormati}</strong> : "rapor"} formatında <strong>{editLock.durum || "Onaylandı"}</strong> olduğu için pasif.
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}>
            <label htmlFor="locked-evrak-no">Evrak No</label>
            <input id="locked-evrak-no" value={form.Evrak_No} onChange={e => patchForm({ Evrak_No: e.target.value })} inputMode="numeric" />
            <button type="button" className={nf.lockedNoticeBtn} disabled={saving} onClick={async () => {
              setSaving(true);
              setSaveErr("");
              try {
                const res = await workspaceFetch(`/api/numune-form/${effectiveId}`, {
                  method: "PATCH", headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ evrakNo: form.Evrak_No }),
                });
                const json = await res.json();
                if (!res.ok) throw new Error(json.error || "Evrak No güncellenemedi");
                setForm(f => ({ ...f, Evrak_No: json.evrakNo }));
                router.refresh();
              } catch (error: unknown) {
                setSaveErr(error instanceof Error ? error.message : "Evrak No güncellenemedi");
              } finally { setSaving(false); }
            }}>Evrak No Güncelle</button>
          </div>
        </div>
      )}

      <div className={nf.tabs}>
        {TABS.map((label, i) => {
          const locked = i > 0 && !tabsUnlocked;
          return (
            <button
              key={label}
              type="button"
              className={`${nf.tab} ${tab === i ? nf.tabActive : ""} ${locked ? nf.tabLocked : ""}`}
              title={locked ? "Önce Numune Bilgileri'ni kaydedin" : undefined}
              onClick={() => {
                if (locked) {
                  setSaveErr('Diğer sekmelere geçmek için önce "Numune Bilgileri"ni kaydedin.');
                  setTab(0);
                  return;
                }
                setSaveErr("");
                setTab(i);
              }}
            >
              {label}
              {locked && <span aria-hidden style={{ marginLeft: 5, opacity: 0.5 }}>🔒</span>}
            </button>
          );
        })}
      </div>

      <fieldset className={nf.readOnlyFieldset} disabled={editLock.locked}>
      <div className={nf.panel}>
        {tab === 0 && (
          <Tab1Bilgiler
            form={form}
            onChange={patchForm}
            lookup={lookup}
            loadingNos={loadingNos}
          />
        )}
        {tab === 1 && (
          <Tab2Hizmetler tarih={form.Tarih} rows={hizmetler} onChange={setHizmetler} />
        )}
        {tab === 2 && <Tab4Gecmis recordId={recordId ?? null} />}
      </div>
      </fieldset>
      {revisionFormat && effectiveId && (
        <section style={{ marginTop: 20 }}>
          <h2>Son rapor üzerinden revizyon — Rev.{form.Revno}</h2>
          <iframe title="Rapor revizyon editörü" src={`/rapor-onay-print/${effectiveId}/duzenle?format=${encodeURIComponent(revisionFormat)}`} style={{ width: "100%", height: "80vh", border: "1px solid var(--color-border)" }} />
        </section>
      )}

      <footer className={nf.saveBar}>
        {isEdit && effectiveId != null && (
          <button
            type="button"
            className={styles.saveBtn}
            style={{ background: "var(--color-surface)", color: "var(--color-text-primary)", border: "1px solid var(--color-border)", marginRight: 8 }}
            onClick={async () => {
              try {
                const r = await workspaceFetch(`/api/numune-form/barcode-data?ids=${effectiveId}`);
                const j = await r.json();
                if (!r.ok) throw new Error(j.error || "Barkod verisi alınamadı");
                const mod = await import("../yeni-numune/printBarcode");
                mod.printBarcodes(j.data || []);
              } catch (e: any) {
                setSaveErr(e.message || "Barkod yazdırılamadı");
              }
            }}
            disabled={saving}
            title="Bu numune için bölüme göre barkod yazdır"
          >
            🏷  Barkod Yazdır
          </button>
        )}
        <button type="button" className={styles.saveBtn} onClick={() => void handleSave()} disabled={saving || editLock.locked}>
          {saving ? "Kaydediliyor…" : isEdit ? "Güncelle" : "Kaydet"}
        </button>
      </footer>


    </div>
  );
}
