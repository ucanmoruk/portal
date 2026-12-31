// "Ürün Ekle AI" veritabanı işlemleri: kayıtlı ürün eşleştirme, stok girişi ve yeni kart açma.
import { z } from "zod";
import { cosmoPool } from "@/lib/db";
import { hasMysqlConfig } from "@/lib/mysqlCompat";
import { createKysStock, createKysStockMovement, ensureKysSchema } from "@/lib/kysStore";
import { miktarYaz } from "@/lib/miktar";
import { emptyKysProduct, normalizeKysProduct, readKysProduct } from "@/lib/kysProduct";
import { ean13Yap, gecerliTarih, urunEsle, type Eslesme, type KayitliUrun } from "@/lib/urunEtiket";

/** Kullanıcıya olduğu gibi gösterilebilecek hata. `kayitli`: aynı kod ya da barkodla, kullanıcının seçebileceği bir kart var. */
export class UrunKayitHatasi extends Error { constructor(mesaj: string, readonly kayitli = false) { super(mesaj); } }

export type Kaydeden = { userId: string; userName: string; firmalar: string[] };

/** Ürün listesi yalnızca Root ve Spektrotek'i kapsar; Unique laboratuvar stoğu kendi sayfasından yönetilir. */
export const urunFirmalari = (firmalar: string[]) => firmalar.filter(f => f === "Root" || f === "Spektrotek");

const metin = (sinir: number) => z.string().trim().max(sinir);
export const UrunKayitIstegi = z.object({
  istekId: z.string().regex(/^[a-z0-9]{12,40}$/),
  stokId: z.number().int().positive().optional(),
  miktar: z.number().min(0).max(1_000_000),
  lot: metin(120), seriNo: metin(80),
  skt: metin(10).refine(t => !t || gecerliTarih(t) === t, "Son kullanma tarihi geçersiz."),
  marka: metin(160),
  kart: z.object({
    kaynak: z.enum(["Root", "Spektrotek"]),
    kod: metin(80).min(1), ad: metin(220).min(1), orijinalAd: metin(220), kategori: metin(60),
    barkod: metin(20).refine(b => !b || ean13Yap(b) !== "", "Barkod geçerli bir EAN-13 olmalıdır. Boş bırakırsanız otomatik oluşturulur.").transform(ean13Yap),
    birim: metin(40), casNo: metin(80), depoYeri: metin(220), kisaAciklama: metin(1000), teknikBilgi: metin(8000),
  }).optional(),
}).refine(i => Boolean(i.stokId) !== Boolean(i.kart), "Kayıtlı ürün veya yeni kart bilgisi gönderilmelidir.")
  .refine(i => !i.stokId || i.miktar > 0, "Kayıtlı ürüne eklenecek miktar 0'dan büyük olmalıdır.");
export type UrunKayit = z.infer<typeof UrunKayitIstegi>;

type Satir = Record<string, unknown>;

export async function kayitliUrunler(): Promise<KayitliUrun[]> {
  await ensureKysSchema();
  const sonuc = await (await cosmoPool).request()
    .query("SELECT ID, Kod, Ad, Barkod, Kaynak, Birim, StokMiktari, StokDurumu, UrunBilgileri, GorselDosyaAdi FROM KysStokKart");
  return sonuc.recordset.map((r: Satir) => ({
    id: Number(r.ID), kod: String(r.Kod ?? ""), ad: String(r.Ad ?? ""), barkod: String(r.Barkod ?? "").trim(), kaynak: String(r.Kaynak ?? ""),
    birim: String(r.Birim ?? "") || "Adet", stokMiktari: Number(r.StokMiktari ?? 0), durum: String(r.StokDurumu ?? "") || "Aktif",
    kategori: readKysProduct(r.UrunBilgileri).kategori, eskiKapak: Boolean(r.GorselDosyaAdi),
  }));
}

export async function etiketEslesmeleri(urunler: KayitliUrun[], etiket: { kod: string; barkod: string }, firmalar: string[]): Promise<Eslesme[]> {
  const bulunan = urunEsle(urunler.filter(u => firmalar.includes(u.kaynak)), etiket);
  const pool = await cosmoPool;
  return Promise.all(bulunan.map(async ({ urun, kesin }) => {
    const foto = await pool.request().input("ID", urun.id).query("SELECT COUNT(*) AS Adet FROM KysStokGorsel WHERE StokID = @ID AND Silindi = 0");
    const { id, kod, ad, kaynak, birim, stokMiktari, durum } = urun;
    return { id, kod, ad, kaynak, birim, stokMiktari, durum, kesin, gorselSayisi: Number(foto.recordset[0]?.Adet ?? 0) + (urun.eskiKapak ? 1 : 0) };
  }));
}

const seriNotu = (seriNo: string) => `Seri No: ${seriNo} ·`;

/** Aynı seri numarası daha önce girildiyse tarihini döndürür (aynı kutunun iki kez okutulmasına karşı). */
export async function seriNoGecmisi(seriNo: string, stokIdleri: number[]): Promise<string | null> {
  if (!/^[A-Za-z0-9./-]{4,80}$/.test(seriNo) || !stokIdleri.length) return null;
  const sonuc = await (await cosmoPool).request().input("Seri", `%${seriNotu(seriNo)}%`)
    .query(`SELECT StokGirisTarihi FROM KysStokHareket WHERE StokID IN (${stokIdleri.map(Number).join(",")}) AND Aciklama LIKE @Seri ORDER BY ID DESC`);
  const tarih = sonuc.recordset[0]?.StokGirisTarihi;
  return tarih ? (tarih instanceof Date ? tarih.toISOString() : String(tarih)).slice(0, 10) : null;
}

/** Türkiye saatine göre bugün. */
const bugun = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });

/** Mevcut ürüne stok girişi yapar ya da yeni kartı ilk stoğuyla açar; tek işlemdir, yinelenen istek ikinci kez yazılmaz. */
export async function urunKaydet(istek: UrunKayit, kisi: Kaydeden): Promise<{ id: number; kod: string; yeni: boolean; stokMiktari: number; birim: string }> {
  if (istek.kart && !kisi.firmalar.includes(istek.kart.kaynak)) throw new UrunKayitHatasi("Bu firma için ürün ekleme yetkiniz yok.");
  await ensureKysSchema();
  const ref = `ref ${istek.istekId}`;
  const aciklama = (bas: string) => [bas, "Etiketten ekleme (AI)", istek.seriNo && seriNotu(istek.seriNo).slice(0, -2), ref].filter(Boolean).join(" · ");
  const tx = await (await cosmoPool).transaction();
  await tx.begin();
  try {
    const kilit = (kosul: string) => hasMysqlConfig()
      ? `SELECT ID, Kod, Birim, Kaynak, StokMiktari FROM KysStokKart WHERE ${kosul} FOR UPDATE`
      : `SELECT ID, Kod, Birim, Kaynak, StokMiktari FROM KysStokKart WITH (UPDLOCK, HOLDLOCK) WHERE ${kosul}`;
    const hareket = (stokId: number, birim: string, bas: string) => createKysStockMovement(stokId, {
      hareketTipi: "Giriş", miktar: istek.miktar, birim, marka: istek.marka, lot: istek.lot, skt: istek.skt || null,
      stokGirisTarihi: bugun(), aciklama: aciklama(bas), kullaniciId: kisi.userId, kullaniciAd: kisi.userName,
    }, tx);

    const bulunan = (await (istek.stokId
      ? tx.request().input("ID", istek.stokId).query(kilit("ID = @ID"))
      : tx.request().input("Kod", istek.kart!.kod).query(kilit("Kod = @Kod")))).recordset[0] as Satir | undefined;
    // Yanıtı kaybolan istek yinelenirse aynı sonuç döner; bilgisi değiştirilmişse ikinci kez yazılmaz.
    const onceki = (await tx.request().input("Kisi", kisi.userId).input("Ref", `%${ref}`)
      .query("SELECT StokID, Miktar FROM KysStokHareket WHERE KullaniciID = @Kisi AND Aciklama LIKE @Ref")).recordset[0] as Satir | undefined;
    if (onceki && !(bulunan && Number(bulunan.ID) === Number(onceki.StokID) && Number(onceki.Miktar) === istek.miktar))
      throw new UrunKayitHatasi(`Bu okutma ${miktarYaz(Number(onceki.Miktar))} miktarla zaten kaydedildi. Değişikliği ürün kartından yapın ya da etiketi yeniden okutun.`);
    if (bulunan) {
      const id = Number(bulunan.ID), birim = String(bulunan.Birim ?? "") || "Adet", mevcut = Number(bulunan.StokMiktari ?? 0);
      const yetkili = kisi.firmalar.includes(String(bulunan.Kaynak));
      if (onceki && yetkili) { await tx.commit(); return { id, kod: String(bulunan.Kod), yeni: !istek.stokId, stokMiktari: mevcut, birim }; }
      if (!istek.stokId) throw new UrunKayitHatasi(yetkili
        ? "Bu ürün kodu zaten kayıtlı. Aşağıdan mevcut ürünü seçin ya da kodu düzeltin."
        : "Bu ürün kodu, ürün listesi dışındaki bir stok kartında kullanılıyor. Farklı bir kod girin.", yetkili);
      if (!yetkili) throw new UrunKayitHatasi("Bu firmanın stoğu için yetkiniz yok.");
      await hareket(id, birim, "");
      await tx.commit();
      return { id, kod: String(bulunan.Kod), yeni: false, stokMiktari: Math.round((mevcut + istek.miktar) * 1e4) / 1e4, birim };
    }
    if (!istek.kart) throw new UrunKayitHatasi("Stok kartı bulunamadı.");

    const { kart } = istek;
    if (kart.barkod) {
      const ayni = await tx.request().input("Barkod", kart.barkod).query("SELECT ID FROM KysStokKart WHERE Barkod = @Barkod");
      if (ayni.recordset[0]) throw new UrunKayitHatasi("Bu barkod başka bir stok kartında kullanılıyor. O ürünü seçin ya da barkodu silin.", true);
    }
    const birim = kart.birim || "Adet";
    const id = await createKysStock({
      kaynak: kart.kaynak, kod: kart.kod, ad: kart.ad, name: kart.orijinalAd, barkod: kart.barkod, malzemeTuru: kart.kategori || "Ürün",
      birim, casNo: kart.casNo, saklamaKosullari: kart.depoYeri,
      urun: normalizeKysProduct({ ...emptyKysProduct, kategori: kart.kategori, marka: istek.marka, kisaAciklama: kart.kisaAciklama, urunAciklamasi: kart.teknikBilgi }, kart.kaynak),
    }, tx);
    if (istek.miktar > 0) await hareket(id, birim, "İlk stok kaydı");
    await tx.commit();
    return { id, kod: kart.kod, yeni: true, stokMiktari: istek.miktar, birim };
  } catch (hata) {
    await tx.rollback();
    throw hata;
  }
}
