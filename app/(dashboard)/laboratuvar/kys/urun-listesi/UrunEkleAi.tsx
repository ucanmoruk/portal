"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, ScanLine, X } from "lucide-react";
import { miktarOku, miktarYaz } from "@/lib/miktar";
import type { Eslesme, EtiketBilgisi } from "@/lib/urunEtiket";
import { fotoDosyaAdi } from "@/lib/urunFoto/katalog";
import { barkodlariOku, jpegYap, katalogFotosu } from "@/lib/urunFoto/tarayici";
import KameraCekim from "./KameraCekim";
import UrunKayitFormu, { formaCevir, type Form } from "./UrunKayitFormu";
import styles from "./urunEkleAi.module.css";

const ADIMLAR = [
  { baslik: "Ürünün etiketini okut", aciklama: "Yapay zekâ marka, ürün kodu, barkod ve etiketteki teknik bilgileri okur." },
  { baslik: "Ürün fotoğrafını çek", aciklama: "Arka plan temizlenir, fotoğraf boyutlandırılır ve ürün koduyla isimlendirilir." },
  { baslik: "Stok kaydı ve kontrol", aciklama: "Mevcut ürünse stok miktarı güncellenir, yeni ürünse kart açılır." },
];

type Okuma = { etiket: EtiketBilgisi; eslesmeler: Eslesme[]; seriNoTarihi: string | null; kategoriler: string[] };
type Foto = { temiz: Blob | null; orijinal: Blob; temizUrl: string; orijinalUrl: string; temizSecili: boolean };
type Kayit = { id: number; kod: string; yeni: boolean; stokMiktari: number; birim: string };

class SunucuHatasi extends Error { constructor(mesaj: string, readonly eslesmeler?: Eslesme[]) { super(mesaj); } }

async function gonder<T>(adres: string, ayar: RequestInit): Promise<T> {
  // Eski Safari sürümlerinde AbortSignal.timeout yok; orada süre sınırı olmadan devam edilir.
  const yanit = await fetch(adres, { method: "POST", signal: AbortSignal.timeout?.(60_000), ...ayar })
    .catch(() => { throw new Error("Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin."); });
  const govde = await yanit.json().catch(() => ({}));
  if (!yanit.ok) throw new SunucuHatasi(govde.error || "İşlem tamamlanamadı. Tekrar deneyin.", govde.eslesmeler);
  return govde as T;
}
const yeniIstekId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, "0")).join("");

function Sihirbaz({ kaynaklar, onKapat, onKaydedildi }: { kaynaklar: string[]; onKapat: () => void; onKaydedildi: () => void }) {
  const pencere = useRef<HTMLDialogElement>(null), govde = useRef<HTMLDivElement>(null), iptal = useRef<AbortController | null>(null), adresler = useRef<string[]>([]);
  const varsayilan = kaynaklar.includes("Spektrotek") ? "Spektrotek" : kaynaklar[0];
  const [adim, setAdim] = useState(0);
  const [mesgul, setMesgul] = useState("");
  const [hata, setHata] = useState("");
  const [etiketUrl, setEtiketUrl] = useState("");
  const [okuma, setOkuma] = useState<Okuma | null>(null);
  const [eslesmeler, setEslesmeler] = useState<Eslesme[]>([]);
  const [foto, setFoto] = useState<Foto | null>(null);
  const [form, setForm] = useState<Form>(() => formaCevir(null, varsayilan));
  const [secim, setSecim] = useState<number | "yeni" | null>("yeni");
  const [istekId, setIstekId] = useState(yeniIstekId);
  const [kayit, setKayit] = useState<Kayit | null>(null);
  const [fotoHatasi, setFotoHatasi] = useState("");

  useEffect(() => {
    const d = pencere.current, url = adresler.current;
    if (d && !d.open) d.showModal();
    return () => { iptal.current?.abort(); url.forEach(u => URL.revokeObjectURL(u)); };
  }, []);
  useEffect(() => { govde.current?.scrollTo(0, 0); }, [adim, kayit]);

  const adresAc = (blob: Blob) => { const url = URL.createObjectURL(blob); adresler.current.push(url); return url; };
  const mevcut = eslesmeler.find(e => e.id === secim);

  async function etiketOku(tuval: HTMLCanvasElement) {
    setHata(""); setMesgul("Etiket okunuyor…");
    const kontrol = iptal.current = new AbortController();
    try {
      const blob = await jpegYap(tuval);
      setEtiketUrl(adresAc(blob));
      const govde = new FormData();
      govde.append("file", new File([blob], "etiket.jpg", { type: "image/jpeg" }));
      for (const barkod of await barkodlariOku(tuval)) govde.append("barkod", barkod);
      const sonuc = await gonder<Okuma>("/api/kys/stoklar/etiket", { body: govde, signal: kontrol.signal });
      setOkuma(sonuc);
      setForm(formaCevir(sonuc.etiket, varsayilan));
      setEslesmeler(sonuc.eslesmeler);
      // Yalnızca tek ve kesin eşleşme kendiliğinden seçilir; kalanına kullanıcı karar verir.
      const [ilk, ...kalan] = sonuc.eslesmeler;
      setSecim(!ilk ? "yeni" : ilk.kesin && !kalan.length ? ilk.id : null);
      setIstekId(yeniIstekId());
      setAdim(1);
    } catch (e) { if (!kontrol.signal.aborted) setHata((e as Error).message); }
    finally { if (!kontrol.signal.aborted) setMesgul(""); }
  }

  async function fotoIsle(tuval: HTMLCanvasElement) {
    setHata(""); setMesgul("Arka plan temizleniyor…");
    try {
      const orijinal = await jpegYap(tuval), temiz = await katalogFotosu(tuval);
      setFoto({ orijinal, temiz, orijinalUrl: adresAc(orijinal), temizUrl: temiz ? adresAc(temiz) : "", temizSecili: Boolean(temiz) });
    } catch (e) { setHata((e as Error).message || "Fotoğraf işlenemedi."); }
    finally { setMesgul(""); }
  }

  async function fotoYukle(k: Kayit) {
    setFotoHatasi("");
    if (!foto) return;
    const blob = foto.temizSecili && foto.temiz ? foto.temiz : foto.orijinal, govde = new FormData();
    govde.append("file", new File([blob], fotoDosyaAdi(k.kod, mevcut?.gorselSayisi ?? 0), { type: "image/jpeg" }));
    setMesgul("Fotoğraf yükleniyor…");
    try { await gonder(`/api/kys/stoklar/${k.id}/gorseller`, { body: govde }); }
    catch (e) { setFotoHatasi((e as Error).message); }
    finally { setMesgul(""); }
  }

  async function kaydet() {
    const miktar = miktarOku(form.miktar);
    if (Number.isNaN(miktar) || (mevcut && miktar <= 0)) return setHata("Geçerli bir miktar girin.");
    if (!mevcut && (!form.kod.trim() || !form.ad.trim())) return setHata("Ürün kodu ve ürün adı zorunludur.");
    setHata(""); setMesgul("Kaydediliyor…");
    try {
      const { kod, ad, orijinalAd, kategori, barkod, birim, casNo, depoYeri, kisaAciklama, teknikBilgi, kaynak, lot, skt, seriNo, marka } = form;
      const sonuc = await gonder<Kayit>("/api/kys/stoklar/etiket/kaydet", {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ istekId, miktar, lot, skt, seriNo, marka, ...(mevcut ? { stokId: mevcut.id } : { kart: { kod, ad, orijinalAd, kategori, barkod, birim, casNo, depoYeri, kisaAciklama, teknikBilgi, kaynak } }) }),
      });
      // Stok bu noktada kayıtlı: sonuç, fotoğraf yüklemesi beklenmeden gösterilir.
      setKayit(sonuc);
      onKaydedildi();
      await fotoYukle(sonuc);
    } catch (e) {
      setHata((e as Error).message);
      if (e instanceof SunucuHatasi && e.eslesmeler?.length) { setEslesmeler(e.eslesmeler); setSecim(null); }
      govde.current?.scrollTo(0, 0);
    }
    finally { setMesgul(""); }
  }

  function basaDon() {
    setAdim(0); setHata(""); setEtiketUrl(""); setOkuma(null); setEslesmeler([]); setFoto(null); setKayit(null); setFotoHatasi(""); setSecim("yeni");
    setForm(formaCevir(null, varsayilan)); setIstekId(yeniIstekId());
  }

  const kaydediliyor = adim === 2 && mesgul !== "";
  return <dialog ref={pencere} className={styles.pencere} aria-labelledby="ai-baslik" 
    // Dosya seçiciden vazgeçmek de "cancel" olayı üretir; yalnızca pencerenin kendi olayı kapatır.
    onCancel={e => { if (e.target !== e.currentTarget) return; e.preventDefault(); if (!kaydediliyor) onKapat(); }}
    // Tarayıcı ikinci Esc/geri tuşunda pencereyi zorla kapatır; kayıt sürerken geri açılır.
    onClose={() => { if (kaydediliyor) pencere.current?.showModal(); else onKapat(); }}>
    <header className={styles.ust}>
      <h2 id="ai-baslik">Ürün Ekle AI</h2>
      <button type="button" aria-label="Kapat" disabled={kaydediliyor} onClick={onKapat}><X size={18} aria-hidden="true" /></button>
    </header>
    <ol className={styles.adimlar}>{ADIMLAR.map((a, i) => <li key={a.baslik} aria-current={!kayit && i === adim ? "step" : undefined} data-bitti={kayit || i < adim ? "" : undefined}><span>{kayit || i < adim ? <Check size={13} aria-hidden="true" /> : i + 1}</span>{["Etiket", "Fotoğraf", "Stok"][i]}</li>)}</ol>

    <div className={styles.govde} ref={govde}>
      {kayit ? <div className={styles.bitti}>
        <span aria-hidden="true"><Check size={30} /></span>
        <h3>{kayit.yeni ? "Yeni ürün kartı açıldı" : "Stok güncellendi"}</h3>
        <p><strong>{kayit.kod}</strong> · stokta {miktarYaz(kayit.stokMiktari)} {kayit.birim}</p>
        {mesgul && <p role="status">{mesgul}</p>}
        {fotoHatasi && <p className={styles.hata} role="alert">Stok kaydedildi ama fotoğraf yüklenemedi: {fotoHatasi}</p>}
        <Link href={`/laboratuvar/kys/urun-listesi/${kayit.id}`}>Ürün kartını aç</Link>
      </div> : <>
        <div className={styles.baslik}><h3>{ADIMLAR[adim].baslik}</h3><p>{ADIMLAR[adim].aciklama}</p></div>
        {hata && <p className={styles.hata} role="alert">{hata}</p>}

        {adim === 0 && (mesgul
          // eslint-disable-next-line @next/next/no-img-element -- cihazdaki geçici fotoğraf
          ? <div className={styles.bekleme}>{etiketUrl && <img src={etiketUrl} alt="Çekilen etiket" />}<p role="status">{mesgul}</p></div>
          : <KameraCekim ipucu="Etiketin tamamı net görünsün; parlama olmasın." sinir={1600} onFoto={t => void etiketOku(t)} />)}

        {adim === 1 && <>
          {okuma && <p className={styles.ozet}><Check size={15} aria-hidden="true" /><span><strong>{[okuma.etiket.marka, okuma.etiket.kod].filter(Boolean).join(" · ") || "Etiket okundu"}</strong>{mevcut ? ` kayıtlı; ${mevcut.gorselSayisi ? `${mevcut.gorselSayisi} fotoğrafı var, bu adımı atlayabilirsiniz.` : "henüz fotoğrafı yok."}` : okuma.etiket.ad && ` ${okuma.etiket.ad}`}</span></p>}
          {foto ? <div className={styles.onizleme}>
            {/* eslint-disable-next-line @next/next/no-img-element -- cihazdaki geçici fotoğraf */}
            <img src={foto.temizSecili ? foto.temizUrl : foto.orijinalUrl} alt="Kaydedilecek ürün fotoğrafı" />
            {foto.temiz ? <div className={styles.secici} role="group" aria-label="Fotoğraf seçimi">
              <button type="button" aria-pressed={foto.temizSecili} onClick={() => setFoto({ ...foto, temizSecili: true })}>Temizlenmiş</button>
              <button type="button" aria-pressed={!foto.temizSecili} onClick={() => setFoto({ ...foto, temizSecili: false })}>Orijinal</button>
            </div> : <p className={styles.uyari}>Ürün arka plandan ayrılamadı; orijinal fotoğraf kullanılacak. Düz bir zeminde yeniden çekebilirsiniz.</p>}
          </div> : mesgul ? <div className={styles.bekleme}><p role="status">{mesgul}</p></div>
            : <KameraCekim ipucu="Ürünün tamamı çerçevenin içinde kalsın. Düz zemin daha temiz sonuç verir." sinir={1400} onFoto={t => void fotoIsle(t)} />}
        </>}

        {adim === 2 && <>
          <div className={styles.kontrol}>
            {/* eslint-disable-next-line @next/next/no-img-element -- cihazdaki geçici fotoğraf */}
            {etiketUrl && <figure><a href={etiketUrl} target="_blank" rel="noreferrer"><img src={etiketUrl} alt="Etiket fotoğrafını büyüt" /></a><figcaption>Etiket</figcaption></figure>}
            {/* eslint-disable-next-line @next/next/no-img-element -- cihazdaki geçici fotoğraf */}
            {foto && <figure><img src={foto.temizSecili ? foto.temizUrl : foto.orijinalUrl} alt="Ürün fotoğrafı" /><figcaption>{form.kod || mevcut ? fotoDosyaAdi(mevcut?.kod ?? form.kod, mevcut?.gorselSayisi ?? 0) : "Fotoğraf"}</figcaption></figure>}
          </div>
          {okuma?.seriNoTarihi && <p className={styles.uyari} role="alert">Bu seri no {okuma.seriNoTarihi.split("-").reverse().join(".")} tarihinde zaten stoğa girilmiş. Aynı ürünü ikinci kez eklemediğinizden emin olun.</p>}
          {!!okuma?.etiket.belirsiz.length && <p className={styles.uyari}>Tam okunamayan bilgiler: {okuma.etiket.belirsiz.join(", ")}. Etiketle karşılaştırın.</p>}
          <UrunKayitFormu form={form} setForm={setForm} eslesmeler={eslesmeler} secim={secim} setSecim={setSecim} kaynaklar={kaynaklar} kategoriler={okuma?.kategoriler ?? []} etiketBarkodu={okuma?.etiket.etiketBarkodu ?? ""} disabled={mesgul !== ""} />
        </>}
      </>}
    </div>

    <footer className={styles.alt}>
      {kayit ? <>
        {fotoHatasi && <button type="button" className={styles.ikincil} disabled={mesgul !== ""} onClick={() => void fotoYukle(kayit)}>Fotoğrafı tekrar yükle</button>}
        <button type="button" className={styles.ikincil} disabled={mesgul !== ""} onClick={onKapat}>Kapat</button>
        <button type="button" className={styles.birincil} disabled={mesgul !== ""} onClick={basaDon}>Yeni ürün okut</button>
      </> : adim === 0 ? <button type="button" className={styles.yalin} disabled={mesgul !== ""} onClick={() => { setHata(""); setAdim(1); }}>Etiketsiz devam et, elle gir</button>
        : adim === 1 ? <>
          <button type="button" className={styles.yalin} disabled={mesgul !== ""} onClick={basaDon}>Etiketi yeniden okut</button>
          {foto && <button type="button" className={styles.ikincil} onClick={() => setFoto(null)}>Yeniden çek</button>}
          <button type="button" className={foto ? styles.birincil : styles.ikincil} disabled={mesgul !== ""} onClick={() => { setHata(""); setAdim(2); }}>{foto ? "Devam" : "Fotoğrafı atla"}</button>
        </> : <>
          <button type="button" className={styles.ikincil} disabled={mesgul !== ""} onClick={() => { setHata(""); setAdim(1); }}>Geri</button>
          <button type="button" className={styles.birincil} disabled={mesgul !== "" || secim === null} onClick={() => void kaydet()}>{mesgul || (mevcut ? "Stoğa ekle" : "Ürünü kaydet")}</button>
        </>}
    </footer>
  </dialog>;
}

/** Ürün listesinin üstündeki "Ürün Ekle AI" bölümü. `kaynaklar`: kullanıcının ürün ekleyebildiği firmalar. */
export default function UrunEkleAi({ kaynaklar, onKaydedildi }: { kaynaklar: string[]; onKaydedildi: () => void }) {
  const [acik, setAcik] = useState(false);
  return <section className={styles.bolum} aria-label="Etiketten ürün ekleme">
    <p><strong>Etiketi okutarak ürün ekleyin</strong>Etiket, fotoğraf ve miktar; kart kendiliğinden dolar.</p>
    <button type="button" className={styles.birincil} onClick={() => setAcik(true)}><ScanLine size={18} aria-hidden="true" />Ürün Ekle AI</button>
    {acik && <Sihirbaz kaynaklar={kaynaklar} onKapat={() => setAcik(false)} onKaydedildi={onKaydedildi} />}
  </section>;
}
