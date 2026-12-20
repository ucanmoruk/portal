"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styles from "@/app/styles/table.module.css";
import own from "../urun.module.css";
import { etiketOku, formulOku, inciListesi, miktarOku, type IcindekiAnaliz, type IcindekiSatir } from "@/lib/rootKozUrunIcerik";

type Mod = "etiket" | "formul";
const metneCevir = (s: IcindekiSatir[], mod: Mod) => mod === "etiket"
  ? s.map(r => r.inci).join(", ")
  : s.map(r => (r.miktar == null ? r.inci : `${r.inci}\t${String(r.miktar).replace(".", ",")}`)).join("\n");

/** Ürünün formülü: INCI + oran girişi, CosIng / Kozmetik Yönetmeliği ekleri kontrolü ve etiket INCI listesi. */
export default function IcindekilerBolumu({ id, onListe }: { id: number; onListe?: (inci: string) => void }) {
  const [metin, setMetin] = useState("");
  // Tam formül yoksa kutu/etiket arkasındaki INCI listesi (oransız) girilir.
  const [mod, setMod] = useState<Mod>("etiket");
  const [analiz, setAnaliz] = useState<IcindekiAnaliz[]>([]);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState("");
  const [bilgi, setBilgi] = useState("");
  const excel = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let iptal = false;
    fetch(`/api/root-koz-urun/${id}/icindekiler`).then(r => r.json()).then(d => {
      if (iptal) return;
      if (d.error) { setHata(d.error); return; }
      const ilkMod: Mod = d.analiz.some((a: IcindekiAnaliz) => a.miktar != null) ? "formul" : "etiket";
      setMod(ilkMod);
      setAnaliz(d.analiz);
      setMetin(metneCevir(d.analiz, ilkMod));
    }).catch(() => !iptal && setHata("İçindekiler alınamadı."));
    return () => { iptal = true; };
  }, [id]);

  async function kaydet(satirlar: IcindekiSatir[]) {
    setMesgul(true); setHata(""); setBilgi("");
    try {
      const r = await fetch(`/api/root-koz-urun/${id}/icindekiler`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ satirlar }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "İçindekiler kaydedilemedi.");
      setAnaliz(d.analiz);
      setMetin(metneCevir(d.analiz, mod));
      setBilgi(satirlar.length ? `${satirlar.length} bileşen kaydedildi ve kontrol edildi.` : "İçindekiler temizlendi.");
    } catch (e) {
      setHata(e instanceof Error ? e.message : "İçindekiler kaydedilemedi.");
    } finally {
      setMesgul(false);
    }
  }

  async function excelOku(file: File | undefined) {
    if (!file) return;
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]]);
      // Formül Kontrol ile aynı kolon adları
      const satirlar = rows.map(r => ({
        inci: String(r["INCI İsmi"] ?? r["INCI ismi"] ?? r["INCI"] ?? "").trim(),
        miktar: miktarOku(String(r["Üst Değer(%)"] ?? r["Üst değer(%)"] ?? r["Miktar"] ?? "")),
      })).filter(r => r.inci);
      if (!satirlar.length) { setHata("Excel'de 'INCI İsmi' ve 'Üst Değer(%)' kolonları bulunamadı."); return; }
      setMod("formul");
      setMetin(metneCevir(satirlar, "formul"));
      await kaydet(satirlar);
    } catch {
      setHata("Excel dosyası okunamadı.");
    }
  }

  function modDegistir(yeni: Mod) {
    if (yeni === mod) return;
    // Girilen metin yeni moda taşınır (etiket modunda oranlar düşer)
    const satirlar = mod === "etiket" ? etiketOku(metin) : formulOku(metin);
    setMetin(metneCevir(satirlar, yeni));
    setMod(yeni);
  }
  const oku = () => (mod === "etiket" ? etiketOku(metin) : formulOku(metin));

  const etiketListesi = useMemo(() => inciListesi(analiz), [analiz]);
  useEffect(() => { onListe?.(etiketListesi); }, [etiketListesi, onListe]);
  const toplam = analiz.reduce((s, a) => s + (a.miktar ?? 0), 0);
  const yasak = analiz.flatMap(a => a.uyarilar.filter(u => u.seviye === "yasak").map(u => ({ a, u })));
  const digerUyari = analiz.flatMap(a => a.uyarilar.filter(u => u.seviye !== "yasak").map(u => ({ a, u })));

  return (
    <section className={own.kart}>
      <div className={own.kartUst}>
        <div>
          <h2 className={own.kartBaslik}>İçindekiler (formül)</h2>
          <p className={own.aciklama}>
            {mod === "etiket"
              ? <>Kutu / etiket arkasındaki içindekiler metnini olduğu gibi yapıştırın (virgülle ayrılmış, etiketteki sırayla). &quot;Ingredients:&quot; başlığı ve &quot;(Water)&quot; gibi açıklamalar otomatik temizlenir.</>
              : <>Her satıra bir bileşen: <code>INCI adı</code> + sekme/noktalı virgül + <code>oran %</code>. Formül Kontrol Excel&apos;i de yüklenebilir.</>}
            {" "}Bileşenler CosIng ve Kozmetik Yönetmeliği ekleriyle kontrol edilir; AI metinleri de bu listeyi kullanır.
          </p>
        </div>
        <div className={own.kontroller}>
          <div className={own.modSecici}>
            <button className={mod === "etiket" ? own.modAktif : ""} onClick={() => modDegistir("etiket")}>Etiket listesi</button>
            <button className={mod === "formul" ? own.modAktif : ""} onClick={() => modDegistir("formul")}>Tam formül (oranlı)</button>
          </div>
          {mod === "formul" && <button className={styles.cancelBtn} onClick={() => excel.current?.click()} disabled={mesgul}>Excel yükle</button>}
          <input ref={excel} type="file" hidden accept=".xlsx,.xls" onChange={e => { excelOku(e.target.files?.[0]); e.target.value = ""; }} />
          <button className={styles.saveBtn} onClick={() => kaydet(oku())} disabled={mesgul}>{mesgul ? "Kontrol ediliyor…" : "Kaydet ve kontrol et"}</button>
        </div>
      </div>

      {(hata || bilgi) && <div className={hata ? styles.errorBar : own.bilgiBar}>{hata || bilgi}</div>}

      <div className={styles.formGroup}>
        <textarea rows={mod === "etiket" ? 4 : 6} value={metin} onChange={e => setMetin(e.target.value)} className={own.formulGiris}
          placeholder={mod === "etiket"
            ? "Ingredients: Aqua, Glycerin, Cetearyl Alcohol, Butyrospermum Parkii Butter, Sodium Hyaluronate, Parfum, Phenoxyethanol. [+/- CI 77891]"
            : "AQUA\t78,5\nGLYCERIN\t5\nSODIUM HYALURONATE\t0,1\nPHENOXYETHANOL\t0,8"} />
      </div>

      {analiz.length > 0 && (
        <>
          <div className={own.formulOzet}>
            <span>{analiz.length} bileşen</span>
            <span>{analiz.filter(a => a.eslesti).length} CosIng eşleşmesi</span>
            {mod === "formul" && toplam > 0 && <span className={Math.abs(toplam - 100) > 0.5 ? own.kanit : undefined}>Toplam %{toplam.toFixed(2).replace(".", ",")}</span>}
          </div>

          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr><th>INCI</th>{mod === "formul" && <th style={{ width: 80 }}>%</th>}<th>Fonksiyon</th><th>Yönetmelik</th></tr>
              </thead>
              <tbody>
                {analiz.map((a, i) => {
                  const seviye = a.uyarilar.some(u => u.seviye === "yasak") ? "yasak" : a.uyarilar.some(u => u.seviye === "kanit") ? "kanit" : "";
                  return (
                    <tr key={i}>
                      <td className={styles.tdName}>
                        <span className={seviye === "yasak" ? own.yasak : seviye === "kanit" ? own.kanit : undefined}>{a.inciAdi}</span>
                        {!a.eslesti && <span className={`${styles.badge} ${styles.badgeGray}`} style={{ marginLeft: 6 }}>Eşleşmedi</span>}
                        {/alerjen/i.test(a.kategori) && <span className={`${styles.badge} ${styles.badgeGray}`} style={{ marginLeft: 6 }}>Alerjen</span>}
                      </td>
                      {mod === "formul" && <td className={styles.tdMono}>{a.miktar == null ? "—" : String(a.miktar).replace(".", ",")}</td>}
                      <td className={styles.tdSecondary}>{a.fonksiyonlar.join(", ") || "—"}</td>
                      <td className={styles.tdSecondary}>
                        {a.ekler.length ? a.ekler.map(e => <div key={e.num} title={[e.madde, e.urunTipi, e.diger].filter(Boolean).join("\n")}>{e.ek} ({e.num}){e.maks ? ` · maks. ${e.maks.replace(/\s+/g, " ").trim()}` : ""}</div>) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {(yasak.length > 0 || digerUyari.length > 0) && (
            <div className={own.uyumPanel}>
              <strong>Formül kontrolü</strong>
              <ul>
                {yasak.map(({ a, u }, i) => <li key={`y${i}`} className={own.yasak}><b>Aykırı</b> · {a.inciAdi}: {u.mesaj}</li>)}
                {digerUyari.map(({ a, u }, i) => <li key={`d${i}`} className={u.seviye === "kanit" ? own.kanit : undefined}><b>{u.seviye === "kanit" ? "Kontrol" : "Bilgi"}</b> · {a.inciAdi}: {u.mesaj}</li>)}
              </ul>
            </div>
          )}

          <div className={styles.formGroup}>
            <div className={own.alanUst}>
              <label>Etiket / pazar yeri INCI listesi{mod === "formul" ? " (miktara göre azalan)" : ""}</label>
              <button type="button" className={own.kopyala} onClick={() => { navigator.clipboard.writeText(etiketListesi); setBilgi("INCI listesi panoya kopyalandı."); }}>Kopyala</button>
            </div>
            <textarea rows={3} readOnly value={etiketListesi} />
          </div>
        </>
      )}
    </section>
  );
}
