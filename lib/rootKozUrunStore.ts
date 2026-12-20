// Root Kozmetik ürün listesi — ürün kartı, pazar yeri içeriği ve görseller.
// Root Kozmetik verisi Neon'dan MySQL'e taşındığı için (NeonMigrationControl=mysql)
// yeni tablolar doğrudan aynı MySQL veritabanında, cosmoPool üzerinden tutulur.
import { cosmoPool } from "@/lib/db";
import { hasMysqlConfig } from "@/lib/mysqlCompat";
import { icerikOku, miktarOku, type IcindekiSatir, type UrunIcerik } from "@/lib/rootKozUrunIcerik";
import { trendyolOku, type TrendyolVeri } from "@/lib/rootKozUrunTrendyolVeri";

// g1, g2, t3–t5: Trendyol seti (1–5) · g3, g4: sosyal medya. (g1/g2 adları eski kayıtlarla uyum için korunur.)
export const GORSEL_TURLERI = ["ana", "g1", "g2", "t3", "t4", "t5", "g3", "g4"] as const;
export type GorselTuru = (typeof GORSEL_TURLERI)[number];
export const isGorselTuru = (v: string): v is GorselTuru => (GORSEL_TURLERI as readonly string[]).includes(v);

type Row = Record<string, unknown>;
const str = (row: Row, key: string) => (row[key] == null ? "" : String(row[key]));
const num = (row: Row, key: string) => Number(row[key] ?? 0) || 0;

let schemaReady: Promise<void> | null = null;
function ensureSchema() {
  schemaReady ??= createSchema().catch(error => { schemaReady = null; throw error; });
  return schemaReady;
}

async function createSchema() {
  if (!hasMysqlConfig()) throw new Error("Ürün listesi için MySQL yapılandırması (MYSQL_HOST) gerekli.");
  const pool = await cosmoPool;
  await pool.request().query(`
    CREATE TABLE IF NOT EXISTS RootKozUrun (
      ID INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      UrunAdi VARCHAR(300) NOT NULL,
      Barkod VARCHAR(64) NULL,
      NominalMiktar VARCHAR(60) NULL,
      KisaOzellik TEXT NULL,
      Icerik LONGTEXT NULL,
      IcerikKaynak VARCHAR(20) NULL,
      Durum VARCHAR(20) NOT NULL DEFAULT 'Taslak',
      OlusturanAd VARCHAR(160) NULL,
      CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UpdatedAt DATETIME NULL,
      SilindiMi TINYINT(1) NOT NULL DEFAULT 0,
      KEY IX_RootKozUrun_Barkod (Barkod)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci
  `);
  await pool.request().query(`
    CREATE TABLE IF NOT EXISTS RootKozUrunGorsel (
      ID INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      UrunID INT NOT NULL,
      Tur VARCHAR(10) NOT NULL,
      Kaynak VARCHAR(20) NOT NULL,
      DosyaAdi VARCHAR(255) NOT NULL,
      MimeType VARCHAR(120) NOT NULL,
      Boyut INT NOT NULL,
      FileData LONGBLOB NOT NULL,
      CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY UX_RootKozUrunGorsel (UrunID, Tur)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci
  `);
  await pool.request().query("ALTER TABLE RootKozUrun ADD COLUMN IF NOT EXISTS Icindekiler LONGTEXT NULL");
  await pool.request().query("ALTER TABLE RootKozUrun ADD COLUMN IF NOT EXISTS Trendyol LONGTEXT NULL");
}

/** DB'deki içindekiler JSON'unu güvenle okur. */
export function icindekilerOku(raw: unknown): IcindekiSatir[] {
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  return v.map(r => (r && typeof r === "object" ? r as Record<string, unknown> : {}))
    .map(r => ({ inci: String(r.inci ?? "").trim().slice(0, 300), miktar: typeof r.miktar === "number" ? r.miktar : miktarOku(String(r.miktar ?? "")) }))
    .filter(r => r.inci)
    .slice(0, 250);
}

export type UrunGirdi = { urunAdi: string; barkod: string; nominalMiktar: string; kisaOzellik: string };

export function urunGirdiOku(body: Record<string, unknown>): UrunGirdi {
  const t = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
  const girdi = {
    urunAdi: t(body.urunAdi, 300),
    barkod: t(body.barkod, 64),
    nominalMiktar: t(body.nominalMiktar, 60),
    kisaOzellik: t(body.kisaOzellik, 4000),
  };
  if (!girdi.urunAdi) throw new Error("Ürün adı zorunludur.");
  if (girdi.barkod && !/^[0-9A-Za-z-]+$/.test(girdi.barkod)) throw new Error("Barkod yalnızca rakam/harf içermelidir.");
  return girdi;
}

export type UrunOzet = {
  id: number; urunAdi: string; barkod: string; nominalMiktar: string; durum: string;
  icerikKaynak: string; updatedAt: string; gorseller: string[];
};

export async function listUrunler(search: string): Promise<UrunOzet[]> {
  await ensureSchema();
  const pool = await cosmoPool;
  const q = `%${search.trim()}%`;
  const res = await pool.request().input("Q", q).query(`
    SELECT u.ID, u.UrunAdi, u.Barkod, u.NominalMiktar, u.Durum, u.IcerikKaynak,
           COALESCE(u.UpdatedAt, u.CreatedAt) AS Guncel,
           (SELECT GROUP_CONCAT(g.Tur) FROM RootKozUrunGorsel g WHERE g.UrunID = u.ID) AS Turler
    FROM RootKozUrun u
    WHERE u.SilindiMi = 0 AND (u.UrunAdi LIKE @Q OR u.Barkod LIKE @Q)
    ORDER BY u.ID DESC
  `);
  return (res.recordset as Row[]).map(row => ({
    id: num(row, "ID"), urunAdi: str(row, "UrunAdi"), barkod: str(row, "Barkod"),
    nominalMiktar: str(row, "NominalMiktar"), durum: str(row, "Durum"), icerikKaynak: str(row, "IcerikKaynak"),
    updatedAt: str(row, "Guncel"), gorseller: str(row, "Turler").split(",").filter(Boolean),
  }));
}

export type UrunDetay = UrunOzet & { kisaOzellik: string; icerik: UrunIcerik; icindekiler: IcindekiSatir[]; trendyol: TrendyolVeri; gorselZaman: Record<string, string>; gorselKaynak: Record<string, string> };

export async function getUrun(id: number): Promise<UrunDetay | null> {
  await ensureSchema();
  const pool = await cosmoPool;
  const res = await pool.request().input("ID", id).query(`
    SELECT ID, UrunAdi, Barkod, NominalMiktar, KisaOzellik, Icerik, Icindekiler, Trendyol, IcerikKaynak, Durum,
           COALESCE(UpdatedAt, CreatedAt) AS Guncel
    FROM RootKozUrun WHERE ID = @ID AND SilindiMi = 0
  `);
  const row = res.recordset[0] as Row | undefined;
  if (!row) return null;
  const g = await pool.request().input("ID", id).query("SELECT Tur, Kaynak, CreatedAt FROM RootKozUrunGorsel WHERE UrunID = @ID");
  const gorselZaman: Record<string, string> = {};
  const gorselKaynak: Record<string, string> = {};
  for (const r of g.recordset as Row[]) { gorselZaman[str(r, "Tur")] = str(r, "CreatedAt"); gorselKaynak[str(r, "Tur")] = str(r, "Kaynak"); }
  return {
    id: num(row, "ID"), urunAdi: str(row, "UrunAdi"), barkod: str(row, "Barkod"), nominalMiktar: str(row, "NominalMiktar"),
    kisaOzellik: str(row, "KisaOzellik"), icerik: icerikOku(row.Icerik), icindekiler: icindekilerOku(row.Icindekiler), trendyol: trendyolOku(row.Trendyol), icerikKaynak: str(row, "IcerikKaynak"),
    durum: str(row, "Durum"), updatedAt: str(row, "Guncel"), gorseller: Object.keys(gorselZaman), gorselZaman, gorselKaynak,
  };
}

export async function createUrun(girdi: UrunGirdi, olusturanAd: string): Promise<number> {
  await ensureSchema();
  const pool = await cosmoPool;
  const res = await pool.request()
    .input("UrunAdi", girdi.urunAdi).input("Barkod", girdi.barkod || null)
    .input("NominalMiktar", girdi.nominalMiktar || null).input("KisaOzellik", girdi.kisaOzellik || null)
    .input("OlusturanAd", olusturanAd || null)
    .query(`
      INSERT INTO RootKozUrun (UrunAdi, Barkod, NominalMiktar, KisaOzellik, OlusturanAd)
      OUTPUT INSERTED.ID
      VALUES (@UrunAdi, @Barkod, @NominalMiktar, @KisaOzellik, @OlusturanAd)
    `);
  return Number(res.recordset[0]?.ID ?? res.recordset[0]?.id ?? 0);
}

export async function updateUrun(id: number, girdi: UrunGirdi): Promise<void> {
  await ensureSchema();
  const pool = await cosmoPool;
  const res = await pool.request().input("ID", id)
    .input("UrunAdi", girdi.urunAdi).input("Barkod", girdi.barkod || null)
    .input("NominalMiktar", girdi.nominalMiktar || null).input("KisaOzellik", girdi.kisaOzellik || null)
    .query(`UPDATE RootKozUrun SET UrunAdi=@UrunAdi, Barkod=@Barkod, NominalMiktar=@NominalMiktar,
            KisaOzellik=@KisaOzellik, UpdatedAt=CURRENT_TIMESTAMP WHERE ID=@ID AND SilindiMi=0`);
  if (!res.rowsAffected?.[0]) throw new Error("Ürün bulunamadı.");
}

export async function saveIcerik(id: number, icerik: UrunIcerik, kaynak: "AI" | "Manuel", durum?: "Taslak" | "Onaylandı"): Promise<void> {
  await ensureSchema();
  const pool = await cosmoPool;
  const res = await pool.request().input("ID", id).input("Icerik", JSON.stringify(icerik))
    .input("Kaynak", kaynak).input("Durum", durum || "Taslak")
    .query(`UPDATE RootKozUrun SET Icerik=@Icerik, IcerikKaynak=@Kaynak, Durum=@Durum, UpdatedAt=CURRENT_TIMESTAMP
            WHERE ID=@ID AND SilindiMi=0`);
  if (!res.rowsAffected?.[0]) throw new Error("Ürün bulunamadı.");
}

export async function saveIcindekiler(id: number, satirlar: IcindekiSatir[]): Promise<void> {
  await ensureSchema();
  const pool = await cosmoPool;
  const res = await pool.request().input("ID", id).input("Icindekiler", JSON.stringify(satirlar))
    .query("UPDATE RootKozUrun SET Icindekiler=@Icindekiler, UpdatedAt=CURRENT_TIMESTAMP WHERE ID=@ID AND SilindiMi=0");
  if (!res.rowsAffected?.[0]) throw new Error("Ürün bulunamadı.");
}

export async function saveTrendyol(id: number, veri: TrendyolVeri): Promise<void> {
  await ensureSchema();
  const pool = await cosmoPool;
  const res = await pool.request().input("ID", id).input("Trendyol", JSON.stringify(veri))
    .query("UPDATE RootKozUrun SET Trendyol=@Trendyol, UpdatedAt=CURRENT_TIMESTAMP WHERE ID=@ID AND SilindiMi=0");
  if (!res.rowsAffected?.[0]) throw new Error("Ürün bulunamadı.");
}

export async function deleteUrun(id: number): Promise<void> {
  await ensureSchema();
  const pool = await cosmoPool;
  await pool.request().input("ID", id).query("UPDATE RootKozUrun SET SilindiMi=1, UpdatedAt=CURRENT_TIMESTAMP WHERE ID=@ID");
}

export const MAX_GORSEL_BOYUT = 8 * 1024 * 1024;
const IZINLI_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);

export async function saveGorsel(urunId: number, tur: GorselTuru, file: { dosyaAdi: string; mimeType: string; data: Buffer }, kaynak: "sablon" | "manuel") {
  if (!IZINLI_MIME.has(file.mimeType)) throw new Error("Yalnızca PNG, JPEG veya WEBP yüklenebilir.");
  if (file.data.length > MAX_GORSEL_BOYUT) throw new Error("Görsel 8 MB'dan küçük olmalıdır.");
  await ensureSchema();
  const pool = await cosmoPool;
  const owner = await pool.request().input("ID", urunId).query("SELECT ID FROM RootKozUrun WHERE ID=@ID AND SilindiMi=0");
  if (!owner.recordset.length) throw new Error("Ürün bulunamadı.");
  await pool.request().input("UrunID", urunId).input("Tur", tur).query("DELETE FROM RootKozUrunGorsel WHERE UrunID=@UrunID AND Tur=@Tur");
  await pool.request().input("UrunID", urunId).input("Tur", tur).input("Kaynak", kaynak)
    .input("DosyaAdi", file.dosyaAdi.slice(0, 255)).input("MimeType", file.mimeType)
    .input("Boyut", file.data.length).input("FileData", file.data)
    .query("INSERT INTO RootKozUrunGorsel (UrunID, Tur, Kaynak, DosyaAdi, MimeType, Boyut, FileData) VALUES (@UrunID, @Tur, @Kaynak, @DosyaAdi, @MimeType, @Boyut, @FileData)");
  await pool.request().input("ID", urunId).query("UPDATE RootKozUrun SET UpdatedAt=CURRENT_TIMESTAMP WHERE ID=@ID");
}

export async function getGorsel(urunId: number, tur: GorselTuru) {
  await ensureSchema();
  const pool = await cosmoPool;
  const res = await pool.request().input("UrunID", urunId).input("Tur", tur)
    .query("SELECT DosyaAdi, MimeType, FileData FROM RootKozUrunGorsel WHERE UrunID=@UrunID AND Tur=@Tur");
  const row = res.recordset[0] as Row | undefined;
  if (!row) return null;
  const raw = row.FileData;
  return { dosyaAdi: str(row, "DosyaAdi"), mimeType: str(row, "MimeType"), data: Buffer.isBuffer(raw) ? raw : Buffer.from(raw as Uint8Array) };
}

export async function deleteGorsel(urunId: number, tur: GorselTuru) {
  await ensureSchema();
  const pool = await cosmoPool;
  await pool.request().input("UrunID", urunId).input("Tur", tur).query("DELETE FROM RootKozUrunGorsel WHERE UrunID=@UrunID AND Tur=@Tur");
}
