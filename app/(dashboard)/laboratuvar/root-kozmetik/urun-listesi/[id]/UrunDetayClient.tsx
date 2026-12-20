"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import styles from "@/app/styles/table.module.css";
import own from "../urun.module.css";
import { bosIcerik, icerikMetinleri, uyumKontrol, type UrunIcerik } from "@/lib/rootKozUrunIcerik";
import { SABLONLAR, canvasBlob, gorselYukle, sablonCiz, sablonEksik, urunKatmani, type SablonTuru } from "../gorselSablonlari";
import IcindekilerBolumu from "./IcindekilerBolumu";
import TrendyolBolumu from "./TrendyolBolumu";

type Urun = {
  id: number; urunAdi: string; barkod: string; nominalMiktar: string; kisaOzellik: string; durum: string;
  icerikKaynak: string; updatedAt: string; gorseller: string[]; icerik: UrunIcerik;
  gorselZaman: Record<string, string>; gorselKaynak: Record<string, string>;
};
type Onizleme = { url: string; blob: Blob; mime: string };
type Sekme = "trendyol" | "hepsiburada" | "sosyal" | "gorsel";

const satir = (v: string[]) => v.join("\n");
const temizListe = (v: string[]) => v.map(s => s.trim()).filter(Boolean);

function icerikTemizle(i: UrunIcerik): UrunIcerik {
  const pazar = (p: UrunIcerik["trendyol"]) => ({ baslik: p.baslik.trim(), aciklama: p.aciklama.trim(), ozellikler: temizListe(p.ozellikler) });
  return {
    trendyol: pazar(i.trendyol), hepsiburada: pazar(i.hepsiburada),
    sosyal: { instagram: i.sosyal.instagram.trim(), facebook: i.sosyal.facebook.trim(), hashtagler: temizListe(i.sosyal.hashtagler) },
    gorsel: {
      slogan: i.gorsel.slogan.trim(), maddeler: temizListe(i.gorsel.maddeler), kullanim: temizListe(i.gorsel.kullanim),
      bilesenler: i.gorsel.bilesenler.map(b => ({ ad: b.ad.trim(), aciklama: b.aciklama.trim() })).filter(b => b.ad),
    },
    uyumNotlari: i.uyumNotlari,
  };
}

const icerikVar = (i: UrunIcerik) => icerikMetinleri(i).some(m => m.metin.trim());

export default function UrunDetayClient({ id }: { id: number }) {
  const [urun, setUrun] = useState<Urun | null>(null);
  const [hata, setHata] = useState("");
  const [bilgi, setBilgi] = useState("");
  const [form, setForm] = useState({ urunAdi: "", barkod: "", nominalMiktar: "", kisaOzellik: "" });
  const [icerik, setIcerik] = useState<UrunIcerik>(bosIcerik());
  const [sekme, setSekme] = useState<Sekme>("trendyol");
  const [mesgul, setMesgul] = useState<string>("");
  const [renk, setRenk] = useState("#0071e3");
  const [temizle, setTemizle] = useState(true);
  const [tolerans, setTolerans] = useState(28);
  const [onizleme, setOnizleme] = useState<Partial<Record<SablonTuru, Onizleme>>>({});
  // İçindekiler bölümünden gelen etiket INCI listesi (Trendyol 5. görsel)
  const [inciListe, setInciListe] = useState("");
  // Onaydan sonra Trendyol bölümünü yeniden yüklemek için sayaç
  const [trendyolYenile, setTrendyolYenile] = useState(0);
  const anaInput = useRef<HTMLInputElement>(null);
  const slotInput = useRef<HTMLInputElement>(null);
  const slotHedef = useRef<SablonTuru | null>(null);

  const yukle = useCallback(async (icerikDahil = true) => {
    const r = await fetch(`/api/root-koz-urun/${id}`);
    const d = await r.json();
    if (!r.ok) { setHata(d.error || "Ürün alınamadı."); return; }
    setUrun(d.urun);
    setForm({ urunAdi: d.urun.urunAdi, barkod: d.urun.barkod, nominalMiktar: d.urun.nominalMiktar, kisaOzellik: d.urun.kisaOzellik });
    if (icerikDahil) setIcerik(d.urun.icerik);
  }, [id]);

  useEffect(() => { yukle(); }, [yukle]);

  // Bileşen kapanınca önizleme URL'lerini serbest bırak
  const onizlemeRef = useRef(onizleme);
  useEffect(() => { onizlemeRef.current = onizleme; }, [onizleme]);
  useEffect(() => () => Object.values(onizlemeRef.current).forEach(o => o && URL.revokeObjectURL(o.url)), []);

  const uyarilar = useMemo(() => uyumKontrol(icerikMetinleri(icerik)), [icerik]);
  const yasakVar = uyarilar.some(u => u.seviye === "yasak");

  async function islem(ad: string, fn: () => Promise<void>, basari?: string) {
    setMesgul(ad); setHata(""); setBilgi("");
    try { await fn(); if (basari) setBilgi(basari); }
    catch (e) { setHata(e instanceof Error ? e.message : "İşlem başarısız."); }
    finally { setMesgul(""); }
  }

  async function jsonIstek(url: string, init: RequestInit) {
    const r = await fetch(url, init);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "İşlem başarısız.");
    return d;
  }

  const gorselUrl = (tur: string) => `/api/root-koz-urun/${id}/gorsel/${tur}?v=${encodeURIComponent(urun?.gorselZaman[tur] || "")}`;

  async function gorselGonder(tur: string, file: Blob, ad: string, kaynak: "sablon" | "manuel") {
    const fd = new FormData();
    fd.append("file", new File([file], ad, { type: file.type }));
    fd.append("kaynak", kaynak);
    await jsonIstek(`/api/root-koz-urun/${id}/gorsel/${tur}`, { method: "POST", body: fd });
  }

  // ── Ürün bilgileri ──
  const bilgiKaydet = () => islem("bilgi", async () => {
    await jsonIstek(`/api/root-koz-urun/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    await yukle(false);
  }, "Ürün bilgileri kaydedildi.");

  // ── Şablon görseller ──
  function gorselMetinleri() {
    const maddeler = icerik.gorsel.maddeler.filter(m => m.trim()).length
      ? icerik.gorsel.maddeler
      : form.kisaOzellik.split(/\n|,|•|;|\.\s+/).map(s => s.trim().replace(/\.$/, "")).filter(Boolean).slice(0, 3);
    return { slogan: icerik.gorsel.slogan, maddeler, bilesenler: icerik.gorsel.bilesenler, kullanim: icerik.gorsel.kullanim.filter(k => k.trim()) };
  }

  const gorselleriOlustur = () => islem("olustur", async () => {
    if (!urun?.gorseller.includes("ana")) throw new Error("Önce ürün ana görselini yükleyin.");
    const img = await gorselYukle(gorselUrl("ana"));
    const katman = urunKatmani(img, temizle, tolerans);
    const metin = gorselMetinleri();
    const yeni: Partial<Record<SablonTuru, Onizleme>> = {};
    const atlanan: string[] = [];
    for (const s of SABLONLAR) {
      const eksik = sablonEksik(s.tur, metin);
      if (eksik) { atlanan.push(`${s.ad} (${eksik})`); continue; }
      const c = sablonCiz(s, katman, { urunAdi: form.urunAdi, nominalMiktar: form.nominalMiktar, renk, inci: inciListe, ...metin });
      const blob = await canvasBlob(c, s.mime);
      yeni[s.tur] = { url: URL.createObjectURL(blob), blob, mime: s.mime };
    }
    Object.values(onizleme).forEach(o => o && URL.revokeObjectURL(o.url));
    setOnizleme(yeni);
    setBilgi(atlanan.length
      ? `Önizlemeler hazır. Metni olmadığı için üretilmeyenler: ${atlanan.join(", ")} — "AI ile üret" ya da Görsel metinleri sekmesinden doldurun.`
      : "Önizlemeler hazır. Beğendiklerinizi kaydedin.");
  });

  const onizlemeKaydet = (turler: SablonTuru[]) => islem("kaydet-gorsel", async () => {
    for (const tur of turler) {
      const o = onizleme[tur];
      if (o) await gorselGonder(tur, o.blob, `${tur}.${o.mime === "image/png" ? "png" : "jpg"}`, "sablon");
    }
    setOnizleme(prev => {
      const kalan = { ...prev };
      turler.forEach(t => { if (kalan[t]) URL.revokeObjectURL(kalan[t]!.url); delete kalan[t]; });
      return kalan;
    });
    await yukle(false);
  }, "Görseller kaydedildi.");

  const gorselSil = (tur: string) => islem("sil-" + tur, async () => {
    await jsonIstek(`/api/root-koz-urun/${id}/gorsel/${tur}`, { method: "DELETE" });
    await yukle(false);
  });

  function dosyaSecildi(tur: string, file: File | undefined) {
    if (!file) return;
    islem("yukle-" + tur, async () => {
      await gorselGonder(tur, file, file.name, "manuel");
      if (tur !== "ana") setOnizleme(prev => { const k = { ...prev }; delete k[tur as SablonTuru]; return k; });
      await yukle(false);
    }, "Görsel yüklendi.");
  }

  // ── İçerik ──
  const aiUret = () => {
    if (icerikVar(icerik) && !confirm("Mevcut metinlerin yerine AI ile yeni metin üretilecek. Devam edilsin mi?")) return;
    islem("ai", async () => {
      const d = await jsonIstek(`/api/root-koz-urun/${id}/icerik-uret`, { method: "POST" });
      setIcerik(d.icerik);
      await yukle(false);
    }, "AI metinleri üretti ve taslak olarak kaydetti. Lütfen kontrol edin.");
  };

  const icerikKaydet = (durum: "Taslak" | "Onaylandı") => islem("icerik-" + durum, async () => {
    const temiz = icerikTemizle(icerik);
    const d = await jsonIstek(`/api/root-koz-urun/${id}/icerik`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ icerik: temiz, durum, kaynak: "Manuel" }) });
    setIcerik(temiz);
    await yukle(false);
    if (durum !== "Onaylandı") { setBilgi("Taslak kaydedildi."); return; }
    setTrendyolYenile(n => n + 1);
    const t = d.trendyol as { gonderildi: boolean; mesaj: string; eksikler?: string[] } | null;
    if (!t) setBilgi("İçerik onaylandı. (Trendyol API ayarlı değil; ürün gönderilmedi.)");
    else if (t.gonderildi) setBilgi(`İçerik onaylandı. ${t.mesaj}`);
    else setHata(`İçerik onaylandı, ancak Trendyol'a gönderilmedi: ${t.mesaj}${t.eksikler?.length ? " " + t.eksikler.join(", ") : ""}`);
  });

  const kopyala = (metin: string) => { navigator.clipboard.writeText(metin); setBilgi("Panoya kopyalandı."); };

  const pazarGuncelle = (p: "trendyol" | "hepsiburada", alan: "baslik" | "aciklama" | "ozellikler", deger: string) =>
    setIcerik(i => ({ ...i, [p]: { ...i[p], [alan]: alan === "ozellikler" ? deger.split("\n") : deger } }));

  if (hata && !urun) return <div className={styles.page}><div className={styles.errorBar}>{hata}</div></div>;
  if (!urun) return <div className={styles.page}><div className={styles.loader}>Yükleniyor…</div></div>;

  const anaVar = urun.gorseller.includes("ana");

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <Link href="/laboratuvar/root-kozmetik/urun-listesi" className={own.geri}>‹ Ürün Listesi</Link>
          <h1 className={styles.pageTitle}>{urun.urunAdi}</h1>
          <p className={styles.pageSubtitle}>
            {[urun.nominalMiktar, urun.barkod].filter(Boolean).join(" · ") || "Bilgi eksik"}
            {urun.icerikKaynak && <> · İçerik: {urun.durum} ({urun.icerikKaynak})</>}
          </p>
        </div>
      </div>

      {(hata || bilgi) && <div className={hata ? styles.errorBar : own.bilgiBar}>{hata || bilgi}</div>}

      <div className={own.ikiKolon}>
        <section className={own.kart}>
          <h2 className={own.kartBaslik}>Ürün bilgileri</h2>
          <div className={styles.formGrid}>
            <div className={`${styles.formGroup} ${styles.colSpan2}`}>
              <label>Ürün adı <span className={styles.required}>*</span></label>
              <input value={form.urunAdi} onChange={e => setForm({ ...form, urunAdi: e.target.value })} />
            </div>
            <div className={styles.formGroup}>
              <label>Barkod</label>
              <input value={form.barkod} onChange={e => setForm({ ...form, barkod: e.target.value })} />
            </div>
            <div className={styles.formGroup}>
              <label>Nominal miktar</label>
              <input value={form.nominalMiktar} onChange={e => setForm({ ...form, nominalMiktar: e.target.value })} />
            </div>
            <div className={`${styles.formGroup} ${styles.colSpan2}`}>
              <label>Kısa özellik</label>
              <textarea rows={5} value={form.kisaOzellik} onChange={e => setForm({ ...form, kisaOzellik: e.target.value })} />
            </div>
          </div>
          <div className={own.kartAlt}>
            <button className={styles.saveBtn} onClick={bilgiKaydet} disabled={!!mesgul}>{mesgul === "bilgi" ? "Kaydediliyor…" : "Kaydet"}</button>
          </div>
        </section>

        <section className={own.kart}>
          <h2 className={own.kartBaslik}>Ana görsel</h2>
          <div className={own.anaKutu}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {anaVar ? <img src={gorselUrl("ana")} alt="Ürün ana görseli" /> : <span>Ana görsel yok</span>}
          </div>
          <div className={own.kartAlt}>
            {anaVar && <button className={styles.cancelBtn} onClick={() => gorselSil("ana")} disabled={!!mesgul}>Sil</button>}
            <button className={styles.saveBtn} onClick={() => anaInput.current?.click()} disabled={!!mesgul}>
              {mesgul === "yukle-ana" ? "Yükleniyor…" : anaVar ? "Değiştir" : "Yükle"}
            </button>
            <input ref={anaInput} type="file" hidden accept="image/png,image/jpeg,image/webp"
              onChange={e => { dosyaSecildi("ana", e.target.files?.[0]); e.target.value = ""; }} />
          </div>
        </section>
      </div>

      <IcindekilerBolumu id={id} onListe={setInciListe} />

      <section className={own.kart}>
        <div className={own.kartUst}>
          <div>
            <h2 className={own.kartBaslik}>Görseller</h2>
            <p className={own.aciklama}>Görseller ana görselden şablonla üretilir; ürün fotoğrafı değiştirilmez. İsterseniz her birini elle de yükleyebilirsiniz.</p>
          </div>
          <div className={own.kontroller}>
            <label className={own.kontrol}>Renk <input type="color" value={renk} onChange={e => setRenk(e.target.value)} /></label>
            <label className={own.kontrol}><input type="checkbox" checked={temizle} onChange={e => setTemizle(e.target.checked)} /> Düz arka planı temizle</label>
            {temizle && <label className={own.kontrol}>Hassasiyet <input type="range" min={5} max={80} value={tolerans} onChange={e => setTolerans(Number(e.target.value))} /></label>}
            <button className={styles.saveBtn} onClick={gorselleriOlustur} disabled={!!mesgul || !anaVar}>{mesgul === "olustur" ? "Oluşturuluyor…" : "Görselleri oluştur"}</button>
            {Object.keys(onizleme).length > 0 && (
              <button className={styles.saveBtn} onClick={() => onizlemeKaydet(Object.keys(onizleme) as SablonTuru[])} disabled={!!mesgul}>Tümünü kaydet</button>
            )}
          </div>
        </div>

        {([["trendyol", "Trendyol görselleri", "Ürün sayfasındaki sırayla 5 görsel · 1200×1800"], ["sosyal", "Sosyal medya", "Instagram / Facebook"]] as const).map(([grup, baslik, alt]) => (
        <div key={grup} className={own.grup}>
          <div className={own.grupBaslik}><strong>{baslik}</strong><span>{alt}</span></div>
        <div className={grup === "trendyol" ? own.slotlar5 : own.slotlar}>
          {SABLONLAR.filter(s => s.grup === grup).map(s => {
            const o = onizleme[s.tur];
            const kayitli = urun.gorseller.includes(s.tur);
            const src = o?.url || (kayitli ? gorselUrl(s.tur) : "");
            return (
              <div key={s.tur} className={own.slot}>
                <div className={own.slotGorsel} style={{ aspectRatio: `${s.w} / ${s.h}` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {src ? <img src={src} alt={s.ad} /> : <span>Henüz yok</span>}
                  {o && <span className={own.etiketYeni}>Kaydedilmedi</span>}
                  {!o && kayitli && <span className={own.etiket}>{urun.gorselKaynak[s.tur] === "manuel" ? "Elle yüklendi" : "Şablon"}</span>}
                </div>
                <div className={own.slotBilgi}>
                  <strong>{s.ad}</strong>
                  <span>{s.amac} · {s.w}×{s.h}</span>
                </div>
                <div className={own.slotButonlar}>
                  {o && <button className={own.miniAna} onClick={() => onizlemeKaydet([s.tur])} disabled={!!mesgul}>Kaydet</button>}
                  <button className={own.mini} onClick={() => { slotHedef.current = s.tur; slotInput.current?.click(); }} disabled={!!mesgul}>Elle yükle</button>
                  {src && <a className={own.mini} href={src} download={`${form.urunAdi || "urun"}-${s.tur}.jpg`}>İndir</a>}
                  {kayitli && !o && <button className={own.mini} onClick={() => gorselSil(s.tur)} disabled={!!mesgul}>Sil</button>}
                </div>
              </div>
            );
          })}
        </div>
        </div>
        ))}
        <input ref={slotInput} type="file" hidden accept="image/png,image/jpeg,image/webp"
          onChange={e => { if (slotHedef.current) dosyaSecildi(slotHedef.current, e.target.files?.[0]); e.target.value = ""; }} />
      </section>

      <section className={own.kart}>
        <div className={own.kartUst}>
          <div>
            <h2 className={own.kartBaslik}>Pazar yeri ve sosyal medya metinleri</h2>
            <p className={own.aciklama}>AI yalnızca ürün bilgilerine dayanarak yazar; her kayıtta kozmetik iddia kontrolünden geçer. Metinleri elle de yazıp kaydedebilirsiniz.</p>
          </div>
          <div className={own.kontroller}>
            <button className={styles.saveBtn} onClick={aiUret} disabled={!!mesgul}>{mesgul === "ai" ? "AI yazıyor…" : "AI ile üret"}</button>
          </div>
        </div>

        <div className={styles.cariTabs}>
          {([["trendyol", "Trendyol"], ["hepsiburada", "Hepsiburada"], ["sosyal", "Sosyal medya"], ["gorsel", "Görsel metinleri"]] as [Sekme, string][]).map(([k, l]) => (
            <button key={k} className={sekme === k ? styles.cariTabActive : ""} onClick={() => setSekme(k)}>{l}</button>
          ))}
        </div>

        <div className={own.editor}>
          {(sekme === "trendyol" || sekme === "hepsiburada") && (
            <>
              <Alan etiket={`Başlık (${icerik[sekme].baslik.length} karakter)`} onKopyala={() => kopyala(icerik[sekme].baslik)}>
                <input value={icerik[sekme].baslik} onChange={e => pazarGuncelle(sekme, "baslik", e.target.value)} />
              </Alan>
              <Alan etiket="Açıklama" onKopyala={() => kopyala(icerik[sekme].aciklama)}>
                <textarea rows={8} value={icerik[sekme].aciklama} onChange={e => pazarGuncelle(sekme, "aciklama", e.target.value)} />
              </Alan>
              <Alan etiket="Öne çıkan özellikler (her satıra bir madde)" onKopyala={() => kopyala(temizListe(icerik[sekme].ozellikler).join("\n"))}>
                <textarea rows={5} value={satir(icerik[sekme].ozellikler)} onChange={e => pazarGuncelle(sekme, "ozellikler", e.target.value)} />
              </Alan>
            </>
          )}
          {sekme === "sosyal" && (
            <>
              <Alan etiket="Instagram metni" onKopyala={() => kopyala(`${icerik.sosyal.instagram}\n\n${temizListe(icerik.sosyal.hashtagler).join(" ")}`)}>
                <textarea rows={6} value={icerik.sosyal.instagram} onChange={e => setIcerik(i => ({ ...i, sosyal: { ...i.sosyal, instagram: e.target.value } }))} />
              </Alan>
              <Alan etiket="Facebook metni" onKopyala={() => kopyala(icerik.sosyal.facebook)}>
                <textarea rows={6} value={icerik.sosyal.facebook} onChange={e => setIcerik(i => ({ ...i, sosyal: { ...i.sosyal, facebook: e.target.value } }))} />
              </Alan>
              <Alan etiket="Hashtag'ler (boşlukla ayırın)" onKopyala={() => kopyala(temizListe(icerik.sosyal.hashtagler).join(" "))}>
                <input value={icerik.sosyal.hashtagler.join(" ")} onChange={e => setIcerik(i => ({ ...i, sosyal: { ...i.sosyal, hashtagler: e.target.value.split(" ") } }))} />
              </Alan>
            </>
          )}
          {sekme === "gorsel" && (
            <>
              <Alan etiket="Slogan (gönderi ve hikâye görsellerinde)">
                <input value={icerik.gorsel.slogan} onChange={e => setIcerik(i => ({ ...i, gorsel: { ...i.gorsel, slogan: e.target.value } }))} />
              </Alan>
              <Alan etiket="Görsel maddeleri (her satıra bir, en fazla 3) — özellik kartı, gönderi, hikâye">
                <textarea rows={4} value={satir(icerik.gorsel.maddeler)} onChange={e => setIcerik(i => ({ ...i, gorsel: { ...i.gorsel, maddeler: e.target.value.split("\n") } }))} />
              </Alan>
              <Alan etiket="Öne çıkan bileşenler (her satıra: Bileşen — kısa açıklama, en fazla 3) — Trendyol 3. görsel">
                <BilesenAlani deger={icerik.gorsel.bilesenler} onDegis={b => setIcerik(i => ({ ...i, gorsel: { ...i.gorsel, bilesenler: b } }))} />
              </Alan>
              <Alan etiket="Kullanım adımları (her satıra bir, en fazla 3) — Trendyol 4. görsel">
                <textarea rows={3} value={satir(icerik.gorsel.kullanim)} onChange={e => setIcerik(i => ({ ...i, gorsel: { ...i.gorsel, kullanim: e.target.value.split("\n") } }))} />
              </Alan>
              <p className={own.aciklama}>Bu alanlar değiştiğinde &quot;Görselleri oluştur&quot; ile görselleri yeniden üretin.</p>
            </>
          )}
        </div>

        {(uyarilar.length > 0 || icerik.uyumNotlari.length > 0) && (
          <div className={own.uyumPanel}>
            <strong>Yönetmelik kontrolü</strong>
            <ul>
              {uyarilar.map((u, i) => (
                <li key={i} className={u.seviye === "yasak" ? own.yasak : own.kanit}>
                  <b>{u.seviye === "yasak" ? "Aykırı" : "Kanıt gerekli"}</b> · {u.alan}: &quot;{u.ifade}&quot; — {u.mesaj}
                </li>
              ))}
              {icerik.uyumNotlari.map((n, i) => <li key={`n${i}`} className={own.kanit}><b>AI notu</b> · {n}</li>)}
            </ul>
          </div>
        )}

        <div className={own.kartAlt}>
          <button className={styles.cancelBtn} onClick={() => icerikKaydet("Taslak")} disabled={!!mesgul}>Taslak kaydet</button>
          <button className={styles.saveBtn} onClick={() => icerikKaydet("Onaylandı")} disabled={!!mesgul || yasakVar || !icerikVar(icerik)}
            title={yasakVar ? "Aykırı ifadeler düzeltilmeden onaylanamaz" : undefined}>Onayla</button>
        </div>
      </section>

      <TrendyolBolumu id={id} yenile={trendyolYenile} />
    </div>
  );
}

function Alan({ etiket, onKopyala, children }: { etiket: string; onKopyala?: () => void; children: React.ReactNode }) {
  return (
    <div className={styles.formGroup}>
      <div className={own.alanUst}>
        <label>{etiket}</label>
        {onKopyala && <button type="button" className={own.kopyala} onClick={onKopyala}>Kopyala</button>}
      </div>
      {children}
    </div>
  );
}

type Bilesen = { ad: string; aciklama: string };
const bilesenMetni = (b: Bilesen[]) => b.map(x => (x.aciklama ? `${x.ad} — ${x.aciklama}` : x.ad)).join("\n");
const bilesenOku = (t: string): Bilesen[] => t.split("\n").map(l => { const [ad, ...r] = l.split(/\s+[—–-]\s+/); return { ad: ad ?? "", aciklama: r.join(" — ") }; });

/** "Ad — açıklama" satırları. Ham metin ayrı tutulur; yoksa yazarken ayraç anında silinir. */
function BilesenAlani({ deger, onDegis }: { deger: Bilesen[]; onDegis: (b: Bilesen[]) => void }) {
  const [metin, setMetin] = useState(() => bilesenMetni(deger));
  const [kaynak, setKaynak] = useState(deger);
  if (deger !== kaynak) { setKaynak(deger); setMetin(bilesenMetni(deger)); }
  return (
    <textarea rows={3} value={metin} placeholder={"Pantenol — kirpiklere bakım\nHyalüronik asit — nem desteği"}
      onChange={e => { const b = bilesenOku(e.target.value); setMetin(e.target.value); setKaynak(b); onDegis(b); }} />
  );
}
