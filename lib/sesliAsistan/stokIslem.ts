// Sesli asistanın veritabanı işlemleri. Hareketler, elle girilenlerle aynı KysStokHareket
// tablosuna yazılır; tarih-saat CreatedAt, kişi KullaniciID/KullaniciAd kolonlarında tutulur.
import { cosmoPool } from "@/lib/db";
import { hasMysqlConfig } from "@/lib/mysqlCompat";
import { createKysStockMovement, ensureKysSchema } from "@/lib/kysStore";
import { KYS_STOCK_SOURCES } from "@/lib/kysStockSources";
import type { StokOzet } from "./komut";

export type AsistanKullanici = { userId: string; userName: string; firmalar: string[]; laboratuvarBirimId: number | null };

/** Kullanıcıya olduğu gibi söylenebilecek hata (DB ayrıntısı sızdırmaz). */
export class AsistanHatasi extends Error {}

const ACIKLAMA_ONEKI = "Sesli asistan: ";
const geriAlAciklamasi = (hareketId: number) => `Sesli asistan geri alma: hareket ${hareketId}`;

function zamanMetni(deger: unknown): string {
  if (!(deger instanceof Date)) return String(deger ?? "");
  // mssql sürücüsü yerel saati UTC bileşenlerinde taşır.
  return deger.toISOString().slice(0, 19).replace("T", " ");
}

export async function asistanStoklari(firmalar: string[]): Promise<StokOzet[]> {
  await ensureKysSchema();
  const kaynaklar = KYS_STOCK_SOURCES.filter(k => firmalar.includes(k));
  if (!kaynaklar.length) return [];
  const sonuc = await (await cosmoPool).request().query(`
    SELECT ID, Kod, Ad, Barkod, Birim, StokMiktari, KritikLimit
    FROM KysStokKart
    WHERE StokDurumu <> 'Pasif' AND Kaynak IN (${kaynaklar.map(k => `'${k}'`).join(",")})
  `);
  return sonuc.recordset.map((r: Record<string, unknown>) => ({
    id: Number(r.ID),
    kod: String(r.Kod ?? ""),
    ad: String(r.Ad ?? ""),
    barkod: String(r.Barkod ?? "").trim(),
    birim: String(r.Birim ?? "") || "Adet",
    stokMiktari: Number(r.StokMiktari ?? 0),
    kritikLimit: Number(r.KritikLimit ?? 0),
  }));
}

/* eslint-disable @typescript-eslint/no-explicit-any -- lib/db havuzu mssql ve MySQL'i ortak any arayüzüyle sunuyor */
async function islemIcinde<T>(is: (tx: any) => Promise<T>): Promise<T> {
  await ensureKysSchema();
  const tx: any = await (await cosmoPool).transaction();
  await tx.begin();
  try {
    const sonuc = await is(tx);
    await tx.commit();
    return sonuc;
  } catch (hata) {
    await tx.rollback();
    throw hata;
  }
}

async function stokKilitle(tx: any, stokId: number, firmalar: string[]) {
  const kolonlar = "ID, Kod, Ad, Birim, StokMiktari, StokDurumu, Kaynak";
  const sonuc = await tx.request().input("StokID", stokId).query(hasMysqlConfig()
    ? `SELECT ${kolonlar} FROM KysStokKart WHERE ID = @StokID FOR UPDATE`
    : `SELECT ${kolonlar} FROM KysStokKart WITH (UPDLOCK, HOLDLOCK) WHERE ID = @StokID`);
  const stok = sonuc.recordset[0];
  if (!stok) throw new AsistanHatasi("Stok kartı bulunamadı.");
  if (!firmalar.includes(String(stok.Kaynak))) throw new AsistanHatasi("Bu firmanın stoğu için yetkin yok.");
  return { kod: String(stok.Kod), ad: String(stok.Ad), birim: String(stok.Birim || "Adet"), miktar: Number(stok.StokMiktari ?? 0) };
}

/** Kişinin kendi birimi yeterliyse oradan, değilse en çok stoğu olan yeterli birimden düşülür. */
async function kaynakBirim(tx: any, stokId: number, miktar: number, kendiBirimi: number | null): Promise<number | null> {
  const sonuc = await tx.request().input("StokID", stokId)
    .query("SELECT BirimID, Miktar FROM KysStokBirimMiktar WHERE StokID = @StokID");
  const yeterli = (sonuc.recordset as { BirimID: number; Miktar: string | number }[])
    .map(b => ({ id: Number(b.BirimID), miktar: Number(b.Miktar) }))
    .filter(b => b.miktar >= miktar)
    .sort((a, b) => b.miktar - a.miktar);
  return (yeterli.find(b => b.id === kendiBirimi) ?? yeterli[0])?.id ?? null;
}

export async function sesliStokDus(
  istek: { stokId: number; miktar: number; metin: string; istekId: string },
  kullanici: AsistanKullanici,
): Promise<{ hareketId: number; kalan: number; zaman: string } | { yetersiz: true; mevcut: number }> {
  const ref = ` · ref ${istek.istekId}`;
  return islemIcinde(async tx => {
    const stok = await stokKilitle(tx, istek.stokId, kullanici.firmalar);
    // Bağlantı kopup istek yinelenirse aynı düşüm ikinci kez yazılmaz.
    const onceki = await tx.request().input("StokID", istek.stokId).input("KullaniciID", kullanici.userId).input("Ref", `%${ref}`)
      .query("SELECT ID, CreatedAt FROM KysStokHareket WHERE StokID = @StokID AND KullaniciID = @KullaniciID AND Aciklama LIKE @Ref");
    if (onceki.recordset[0]) return { hareketId: Number(onceki.recordset[0].ID), kalan: stok.miktar, zaman: zamanMetni(onceki.recordset[0].CreatedAt) };

    if (istek.miktar > stok.miktar) return { yetersiz: true, mevcut: stok.miktar };
    const hareketId = await createKysStockMovement(istek.stokId, {
      hareketTipi: "Çıkış",
      miktar: istek.miktar,
      birim: stok.birim,
      kaynakBirimId: await kaynakBirim(tx, istek.stokId, istek.miktar, kullanici.laboratuvarBirimId),
      aciklama: `${ACIKLAMA_ONEKI}"${istek.metin.replace(/\s+/g, " ").trim().slice(0, 200)}"${ref}`,
      kullaniciId: kullanici.userId,
      kullaniciAd: kullanici.userName,
    }, tx);
    const kayit = await tx.request().input("ID", hareketId).query("SELECT CreatedAt FROM KysStokHareket WHERE ID = @ID");
    return { hareketId, kalan: Math.round((stok.miktar - istek.miktar) * 1e4) / 1e4, zaman: zamanMetni(kayit.recordset[0]?.CreatedAt) };
  });
}

/** Kaydı silmez; izlenebilirlik için ters yönde bir "Giriş" hareketi ekler. */
export async function sesliStokGeriAl(hareketId: number, kullanici: AsistanKullanici) {
  return islemIcinde(async tx => {
    // İlk okuma kilitli olmalı: MySQL anlık görüntüyü ilk kilitsiz SELECT'te sabitler ve
    // eşzamanlı ikinci istek "zaten geri alınmış" kaydını göremezdi.
    const kolonlar = "ID, StokID, HareketTipi, Miktar, KaynakBirimID, Aciklama, KullaniciID";
    const bulunan = await tx.request().input("ID", hareketId).query(hasMysqlConfig()
      ? `SELECT ${kolonlar} FROM KysStokHareket WHERE ID = @ID FOR UPDATE`
      : `SELECT ${kolonlar} FROM KysStokHareket WITH (UPDLOCK, HOLDLOCK) WHERE ID = @ID`);
    const h = bulunan.recordset[0];
    if (!h || h.HareketTipi !== "Çıkış" || String(h.KullaniciID) !== kullanici.userId || !String(h.Aciklama ?? "").startsWith(ACIKLAMA_ONEKI))
      throw new AsistanHatasi("Geri alınacak sesli işlem bulunamadı.");
    const stokId = Number(h.StokID), miktar = Number(h.Miktar);
    const stok = await stokKilitle(tx, stokId, kullanici.firmalar);
    const aciklama = geriAlAciklamasi(hareketId);
    const onceki = await tx.request().input("StokID", stokId).input("Aciklama", aciklama)
      .query("SELECT ID FROM KysStokHareket WHERE StokID = @StokID AND Aciklama = @Aciklama");
    if (onceki.recordset[0]) throw new AsistanHatasi("Bu işlem zaten geri alınmış.");
    await createKysStockMovement(stokId, {
      hareketTipi: "Giriş",
      miktar,
      birim: stok.birim,
      hedefBirimId: h.KaynakBirimID == null ? null : Number(h.KaynakBirimID),
      aciklama,
      kullaniciId: kullanici.userId,
      kullaniciAd: kullanici.userName,
    }, tx);
    return { kod: stok.kod, ad: stok.ad, birim: stok.birim, miktar, kalan: Math.round((stok.miktar + miktar) * 1e4) / 1e4 };
  });
}
