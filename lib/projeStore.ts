import { randomUUID } from "node:crypto";
import { cosmoPool } from "@/lib/db";
import { sanitizeDocumentHtml } from "@/lib/htmlSanitize";
import {
  formatTarih, PROJE_DURUMLARI, PROJE_GORSEL_LIMIT,
  type Proje, type ProjeBolum, type ProjeDegisiklik, type ProjeDetay, type ProjeDurum, type ProjeGecmis, type ProjeGecmisKaydi,
  type ProjeIslem, type ProjeStats, type ProjeSurum, type ProjeSurumDetay,
} from "@/lib/projeTypes";

type Row = Record<string, unknown>;
type Kullanici = { userId: string; userName: string };
type Executor = Pick<Awaited<typeof cosmoPool>, "request">;

/** Kullanıcıya gösterilebilir, beklenen hata (HTTP durumuyla). */
export class ProjeError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const ICERIK_LIMIT = 4 * 1024 * 1024;
const TABLE_OPTIONS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci";

let schemaReady: Promise<void> | null = null;

function ensureSchema() {
  schemaReady ??= createSchema().catch(error => { schemaReady = null; throw error; });
  return schemaReady;
}

async function createSchema() {
  const pool = await cosmoPool;
  await pool.request().query(`CREATE TABLE IF NOT EXISTS PortalProje (
    ID INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    Ad VARCHAR(260) NOT NULL,
    Kategori VARCHAR(120) NOT NULL DEFAULT '',
    Tarih DATE NOT NULL,
    Durum VARCHAR(30) NOT NULL DEFAULT 'Yeni',
    OlusturanID VARCHAR(80) NULL,
    OlusturanAd VARCHAR(160) NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY IX_PortalProje_Durum (Durum, Tarih)
  ) ${TABLE_OPTIONS}`);
  await pool.request().query("ALTER TABLE PortalProje ADD COLUMN IF NOT EXISTS Kategori VARCHAR(120) NOT NULL DEFAULT '' AFTER Ad");
  await pool.request().query(`CREATE TABLE IF NOT EXISTS PortalProjeBolum (
    ID INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    ProjeID INT NOT NULL,
    Sira INT NOT NULL DEFAULT 0,
    Baslik VARCHAR(260) NOT NULL,
    Icerik LONGTEXT NULL,
    GuncelleyenAd VARCHAR(160) NULL,
    GuncellemeUtc DATETIME NOT NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY IX_PortalProjeBolum_Proje (ProjeID, Sira)
  ) ${TABLE_OPTIONS}`);
  await pool.request().query(`CREATE TABLE IF NOT EXISTS PortalProjeGorsel (
    ID VARCHAR(36) NOT NULL PRIMARY KEY,
    ProjeID INT NOT NULL,
    Mime VARCHAR(40) NOT NULL,
    Dosya LONGBLOB NOT NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY IX_PortalProjeGorsel_Proje (ProjeID)
  ) ${TABLE_OPTIONS}`);
  await pool.request().query(`CREATE TABLE IF NOT EXISTS PortalProjeGecmis (
    ID INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    ProjeID INT NOT NULL,
    BolumID INT NULL,
    Islem VARCHAR(40) NOT NULL,
    BolumBaslik VARCHAR(260) NULL,
    Icerik LONGTEXT NULL,
    Degisiklikler TEXT NULL,
    KullaniciID VARCHAR(80) NULL,
    KullaniciAd VARCHAR(160) NOT NULL,
    TarihUtc DATETIME NOT NULL,
    KEY IX_PortalProjeGecmis_Proje (ProjeID, TarihUtc),
    KEY IX_PortalProjeGecmis_Bolum (BolumID, ID)
  ) ${TABLE_OPTIONS}`);
  // Geçmiş eklenmeden önce oluşturulmuş kayıtların bilinen son hâli başlangıç noktası olarak alınır.
  await pool.request().query(`INSERT INTO PortalProjeGecmis (ProjeID, Islem, KullaniciID, KullaniciAd, TarihUtc)
    SELECT p.ID, 'proje-olusturuldu', p.OlusturanID, COALESCE(p.OlusturanAd, 'Bilinmeyen kullanıcı'),
      TIMESTAMPADD(SECOND, TIMESTAMPDIFF(SECOND, NOW(), UTC_TIMESTAMP()), p.CreatedAt)
    FROM PortalProje p WHERE NOT EXISTS (SELECT 1 FROM PortalProjeGecmis g WHERE g.ProjeID = p.ID)`);
  await pool.request().query(`INSERT INTO PortalProjeGecmis (ProjeID, BolumID, Islem, BolumBaslik, Icerik, KullaniciAd, TarihUtc)
    SELECT b.ProjeID, b.ID, 'bolum-onceki', b.Baslik, b.Icerik, COALESCE(b.GuncelleyenAd, 'Bilinmeyen kullanıcı'), b.GuncellemeUtc
    FROM PortalProjeBolum b WHERE NOT EXISTS (SELECT 1 FROM PortalProjeGecmis g WHERE g.BolumID = b.ID)`);
}

async function db() {
  await ensureSchema();
  return cosmoPool;
}

async function transaction<T>(run: (tx: Executor) => Promise<T>): Promise<T> {
  const pool = await db();
  const tx = await pool.transaction();
  await tx.begin();
  let result: T;
  try {
    result = await run(tx);
  } catch (error) {
    await tx.rollback();
    throw error;
  }
  await tx.commit();
  return result;
}

type GecmisGirdisi = { islem: ProjeIslem; bolum?: { id: number; baslik: string; icerik: string }; degisiklikler?: ProjeDegisiklik[] };

/** Değişiklikle aynı işlem (transaction) içinde çağrılır: kayıt ve geçmişi birlikte yazılır ya da hiç yazılmaz. */
async function logGecmis(tx: Executor, projeId: number, user: Kullanici, { islem, bolum, degisiklikler }: GecmisGirdisi) {
  await tx.request()
    .input("projeId", projeId).input("bolumId", bolum?.id ?? null).input("islem", islem)
    .input("baslik", bolum?.baslik ?? null).input("icerik", bolum?.icerik ?? null)
    .input("degisiklikler", degisiklikler?.length ? JSON.stringify(degisiklikler) : null)
    .input("userId", user.userId).input("userName", user.userName)
    .query(`INSERT INTO PortalProjeGecmis (ProjeID, BolumID, Islem, BolumBaslik, Icerik, Degisiklikler, KullaniciID, KullaniciAd, TarihUtc)
      VALUES (@projeId, @bolumId, @islem, @baslik, @icerik, @degisiklikler, @userId, @userName, UTC_TIMESTAMP())`);
}

const text = (value: unknown) => String(value ?? "").trim();

export function parseId(value: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new ProjeError("Geçersiz kayıt numarası.");
  return id;
}

function validateAd(value: unknown, label: string): string {
  const ad = text(value);
  if (!ad) throw new ProjeError(`${label} zorunludur.`);
  if (ad.length > 260) throw new ProjeError(`${label} en fazla 260 karakter olabilir.`);
  return ad;
}

function validateProje(input: Row) {
  const ad = validateAd(input.ad, "Proje adı");
  const tarih = text(input.tarih);
  const parsed = new Date(`${tarih}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== tarih) {
    throw new ProjeError("Geçerli bir tarih girin.");
  }
  const durum = text(input.durum) || "Yeni";
  if (!(PROJE_DURUMLARI as readonly string[]).includes(durum)) throw new ProjeError("Geçerli bir durum seçin.");
  // Alan gönderilmezse undefined kalır; güncellemede mevcut kategori korunur.
  const kategori = input.kategori === undefined ? undefined : text(input.kategori).replace(/\s+/g, " ");
  if (kategori && kategori.length > 120) throw new ProjeError("Kategori en fazla 120 karakter olabilir.");
  return { ad, kategori, tarih, durum };
}

function validateBolum(input: Row) {
  const baslik = validateAd(input.baslik, "Bölüm başlığı");
  const icerik = sanitizeDocumentHtml(input.icerik, { preserveHeadingCase: true });
  if (Buffer.byteLength(icerik) > ICERIK_LIMIT) throw new ProjeError("Bölüm içeriği çok büyük. Görselleri \"Görsel ekle\" ile yükleyin.");
  return { baslik, icerik };
}

function mapProje(row: Row): Proje {
  return {
    id: Number(row.ID),
    ad: String(row.Ad ?? ""),
    kategori: String(row.Kategori ?? ""),
    tarih: String(row.Tarih ?? "").slice(0, 10),
    durum: String(row.Durum) as ProjeDurum,
    olusturanAd: String(row.OlusturanAd ?? ""),
    bolumSayisi: Number(row.BolumSayisi ?? 0),
  };
}

const utcIso = (value: unknown) => `${String(value).replace(" ", "T")}Z`;

function mapBolum(row: Row): ProjeBolum {
  return {
    id: Number(row.ID),
    baslik: String(row.Baslik ?? ""),
    icerik: String(row.Icerik ?? ""),
    guncelleyenAd: String(row.GuncelleyenAd ?? ""),
    guncellemeTarihi: utcIso(row.GuncellemeUtc),
  };
}

const PROJE_SELECT = `SELECT p.ID, p.Ad, p.Kategori, p.Tarih, p.Durum, p.OlusturanAd,
  (SELECT COUNT(*) FROM PortalProjeBolum b WHERE b.ProjeID = p.ID) AS BolumSayisi FROM PortalProje p`;

const SIRALAMA: Record<string, string> = {
  "tarih-desc": "p.Tarih DESC, p.ID DESC",
  "tarih-asc": "p.Tarih ASC, p.ID ASC",
  "no-desc": "p.ID DESC",
  "no-asc": "p.ID ASC",
  "ad-asc": "p.Ad ASC, p.ID ASC",
  // Kategorisizler sonda
  "kategori-asc": "CASE WHEN p.Kategori = '' THEN 1 ELSE 0 END, p.Kategori ASC, p.Tarih DESC, p.ID DESC",
};

export async function listProjeler(params: { search: string; durum: string; kategori: string; baslangic: string; bitis: string; sort: string; page: number; limit: number }) {
  const pool = await db();
  const limit = Math.min(100, Math.max(1, Math.trunc(params.limit) || 25));
  const search = params.search.trim();
  const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

  let where = "WHERE 1=1";
  if (search) where += " AND (p.Ad LIKE @search OR p.Kategori LIKE @search OR CAST(p.ID AS CHAR) = @no)";
  if (params.durum) where += " AND p.Durum = @durum";
  if (params.kategori) where += " AND p.Kategori = @kategori";
  if (isDate(params.baslangic)) where += " AND p.Tarih >= @baslangic";
  if (isDate(params.bitis)) where += " AND p.Tarih <= @bitis";

  const request = () => pool.request()
    .input("search", `%${search.replace(/[\\%_]/g, "\\$&")}%`)
    .input("no", search)
    .input("durum", params.durum)
    .input("kategori", params.kategori)
    .input("baslangic", params.baslangic)
    .input("bitis", params.bitis);

  const [count, statRows, kategoriRows] = await Promise.all([
    request().query(`SELECT COUNT(*) AS Toplam FROM PortalProje p ${where}`),
    pool.request().query("SELECT Durum, COUNT(*) AS Adet FROM PortalProje GROUP BY Durum"),
    pool.request().query("SELECT MIN(Kategori) AS Kategori FROM PortalProje WHERE Kategori <> '' GROUP BY Kategori ORDER BY Kategori"),
  ]);
  const total = Number(count.recordset[0]?.Toplam ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  // Son sayfadaki son kayıt silinince boş sayfada kalınmasın.
  const page = Math.min(totalPages, Math.max(1, Math.trunc(params.page) || 1));

  const rows = await request().input("offset", (page - 1) * limit).input("limit", limit).query(
    `${PROJE_SELECT} ${where} ORDER BY ${SIRALAMA[params.sort] ?? SIRALAMA["tarih-desc"]}
     OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`);

  const stats: ProjeStats = { toplam: 0, "Yeni": 0, "Devam Ediyor": 0, "Tamamlandı": 0 };
  for (const row of statRows.recordset as Row[]) {
    const adet = Number(row.Adet);
    stats.toplam += adet;
    if (String(row.Durum) in stats) stats[String(row.Durum) as ProjeDurum] = adet;
  }
  return { data: (rows.recordset as Row[]).map(mapProje), total, page, totalPages, stats, kategoriler: (kategoriRows.recordset as Row[]).map(row => String(row.Kategori)) };
}

export async function getProje(id: number): Promise<ProjeDetay> {
  const pool = await db();
  const proje = await pool.request().input("id", id).query(`${PROJE_SELECT} WHERE p.ID = @id`);
  if (!proje.recordset[0]) throw new ProjeError("Proje bulunamadı.", 404);
  const bolumler = await pool.request().input("id", id)
    .query("SELECT ID, Baslik, Icerik, GuncelleyenAd, GuncellemeUtc FROM PortalProjeBolum WHERE ProjeID = @id ORDER BY Sira, ID");
  return { ...mapProje(proje.recordset[0] as Row), bolumler: (bolumler.recordset as Row[]).map(mapBolum) };
}

async function requireProje(id: number) {
  const pool = await db();
  const res = await pool.request().input("id", id).query("SELECT ID FROM PortalProje WHERE ID = @id");
  if (!res.recordset[0]) throw new ProjeError("Proje bulunamadı.", 404);
  return pool;
}

/** Projeyi kilitleyerek okur; aynı projedeki eşzamanlı değişiklikler sırayla işlenir ve geçmiş doğru kalır. */
async function lockProje(tx: Executor, id: number): Promise<Proje> {
  const res = await tx.request().input("id", id).query("SELECT ID, Ad, Kategori, Tarih, Durum, OlusturanAd FROM PortalProje WHERE ID = @id FOR UPDATE");
  if (!res.recordset[0]) throw new ProjeError("Proje bulunamadı.", 404);
  return mapProje(res.recordset[0] as Row);
}

export async function createProje(input: Row, user: Kullanici) {
  const { ad, kategori = "", tarih, durum } = validateProje(input);
  return transaction(async tx => {
    const res = await tx.request()
      .input("ad", ad).input("kategori", kategori).input("tarih", tarih).input("durum", durum)
      .input("userId", user.userId).input("userName", user.userName)
      .query(`INSERT INTO PortalProje (Ad, Kategori, Tarih, Durum, OlusturanID, OlusturanAd) OUTPUT INSERTED.ID
        VALUES (@ad, @kategori, @tarih, @durum, @userId, @userName)`);
    const id = Number(res.recordset[0]?.ID);
    await logGecmis(tx, id, user, { islem: "proje-olusturuldu" });
    return { id };
  });
}

export async function updateProje(id: number, input: Row, user: Kullanici) {
  const { ad, kategori: yeniKategori, tarih, durum } = validateProje(input);
  await transaction(async tx => {
    const eski = await lockProje(tx, id);
    const kategori = yeniKategori ?? eski.kategori;
    const degisiklikler = [
      { alan: "Proje adı", onceki: eski.ad, yeni: ad },
      { alan: "Kategori", onceki: eski.kategori, yeni: kategori },
      { alan: "Tarih", onceki: formatTarih(eski.tarih), yeni: formatTarih(tarih) },
      { alan: "Durum", onceki: eski.durum, yeni: durum },
    ].filter(d => d.onceki !== d.yeni);
    if (!degisiklikler.length) return;
    await tx.request().input("id", id).input("ad", ad).input("kategori", kategori).input("tarih", tarih).input("durum", durum)
      .query("UPDATE PortalProje SET Ad = @ad, Kategori = @kategori, Tarih = @tarih, Durum = @durum WHERE ID = @id");
    await logGecmis(tx, id, user, { islem: "proje-guncellendi", degisiklikler });
  });
}

export async function deleteProje(id: number) {
  await transaction(async tx => {
    await lockProje(tx, id);
    for (const table of ["PortalProjeGecmis", "PortalProjeGorsel", "PortalProjeBolum"]) {
      await tx.request().input("id", id).query(`DELETE FROM ${table} WHERE ProjeID = @id`);
    }
    await tx.request().input("id", id).query("DELETE FROM PortalProje WHERE ID = @id");
  });
}

async function findBolum(tx: Executor, projeId: number, bolumId: number): Promise<ProjeBolum | null> {
  const res = await tx.request().input("projeId", projeId).input("id", bolumId)
    .query("SELECT ID, Baslik, Icerik, GuncelleyenAd, GuncellemeUtc FROM PortalProjeBolum WHERE ID = @id AND ProjeID = @projeId");
  return res.recordset[0] ? mapBolum(res.recordset[0] as Row) : null;
}

async function getBolum(tx: Executor, projeId: number, bolumId: number): Promise<ProjeBolum> {
  const bolum = await findBolum(tx, projeId, bolumId);
  if (!bolum) throw new ProjeError("Bölüm bulunamadı.", 404);
  return bolum;
}

async function insertBolum(tx: Executor, projeId: number, { baslik, icerik }: ProjeSurum, user: Kullanici): Promise<ProjeBolum> {
  const sira = await tx.request().input("projeId", projeId)
    .query("SELECT COALESCE(MAX(Sira), 0) AS Son FROM PortalProjeBolum WHERE ProjeID = @projeId");
  const res = await tx.request()
    .input("projeId", projeId).input("sira", Number(sira.recordset[0]?.Son ?? 0) + 1)
    .input("baslik", baslik).input("icerik", icerik).input("userName", user.userName)
    .query(`INSERT INTO PortalProjeBolum (ProjeID, Sira, Baslik, Icerik, GuncelleyenAd, GuncellemeUtc) OUTPUT INSERTED.ID
      VALUES (@projeId, @sira, @baslik, @icerik, @userName, UTC_TIMESTAMP())`);
  return getBolum(tx, projeId, Number(res.recordset[0]?.ID));
}

async function writeBolum(tx: Executor, projeId: number, bolumId: number, { baslik, icerik }: ProjeSurum, user: Kullanici): Promise<ProjeBolum> {
  await tx.request().input("projeId", projeId).input("id", bolumId)
    .input("baslik", baslik).input("icerik", icerik).input("userName", user.userName)
    .query("UPDATE PortalProjeBolum SET Baslik = @baslik, Icerik = @icerik, GuncelleyenAd = @userName, GuncellemeUtc = UTC_TIMESTAMP() WHERE ID = @id AND ProjeID = @projeId");
  return getBolum(tx, projeId, bolumId);
}

const baslikDegisikligi = (onceki: string, yeni: string): ProjeDegisiklik[] => (onceki === yeni ? [] : [{ alan: "Bölüm başlığı", onceki, yeni }]);

export async function createBolum(projeId: number, input: Row, user: Kullanici) {
  const surum = validateBolum(input);
  return transaction(async tx => {
    await lockProje(tx, projeId);
    const bolum = await insertBolum(tx, projeId, surum, user);
    await logGecmis(tx, projeId, user, { islem: "bolum-eklendi", bolum });
    return bolum;
  });
}

export async function updateBolum(projeId: number, bolumId: number, input: Row, user: Kullanici) {
  const surum = validateBolum(input);
  return transaction(async tx => {
    await lockProje(tx, projeId);
    const eski = await getBolum(tx, projeId, bolumId);
    if (eski.baslik === surum.baslik && eski.icerik === surum.icerik) return eski;
    const bolum = await writeBolum(tx, projeId, bolumId, surum, user);
    await logGecmis(tx, projeId, user, { islem: "bolum-guncellendi", bolum, degisiklikler: baslikDegisikligi(eski.baslik, bolum.baslik) });
    return bolum;
  });
}

export async function deleteBolum(projeId: number, bolumId: number, user: Kullanici) {
  await transaction(async tx => {
    await lockProje(tx, projeId);
    const bolum = await getBolum(tx, projeId, bolumId);
    await tx.request().input("projeId", projeId).input("id", bolumId)
      .query("DELETE FROM PortalProjeBolum WHERE ID = @id AND ProjeID = @projeId");
    await logGecmis(tx, projeId, user, { islem: "bolum-silindi", bolum });
  });
}

/** Bölümleri verilen ID sırasına göre dizer. */
export async function reorderBolumler(projeId: number, ids: unknown, user: Kullanici) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every(id => Number.isSafeInteger(id) && id > 0)) {
    throw new ProjeError("Geçersiz bölüm sırası.");
  }
  await transaction(async tx => {
    await lockProje(tx, projeId);
    for (const [index, id] of ids.entries()) {
      await tx.request().input("projeId", projeId).input("id", id).input("sira", index + 1)
        .query("UPDATE PortalProjeBolum SET Sira = @sira WHERE ID = @id AND ProjeID = @projeId");
    }
    // Bölümü birkaç adım taşımak tek katkıdır: aynı kişinin art arda sıralamaları tek kayıtta toplanır.
    const son = await tx.request().input("projeId", projeId)
      .query("SELECT TOP 1 ID, Islem, KullaniciID FROM PortalProjeGecmis WHERE ProjeID = @projeId ORDER BY ID DESC");
    const kayit = son.recordset[0] as Row | undefined;
    if (kayit?.Islem === "bolum-siralandi" && String(kayit.KullaniciID) === user.userId) {
      await tx.request().input("id", Number(kayit.ID)).query("UPDATE PortalProjeGecmis SET TarihUtc = UTC_TIMESTAMP() WHERE ID = @id");
    } else {
      await logGecmis(tx, projeId, user, { islem: "bolum-siralandi" });
    }
  });
}

const GECMIS_SELECT = `SELECT ID, BolumID, Islem, BolumBaslik, Degisiklikler, KullaniciAd, TarihUtc,
  CASE WHEN Icerik IS NULL THEN 0 ELSE 1 END AS SurumVar FROM PortalProjeGecmis`;

function mapGecmis(row: Row): ProjeGecmisKaydi {
  return {
    id: Number(row.ID),
    islem: String(row.Islem) as ProjeIslem,
    bolumId: row.BolumID == null ? null : Number(row.BolumID),
    bolumBaslik: String(row.BolumBaslik ?? ""),
    degisiklikler: row.Degisiklikler ? JSON.parse(String(row.Degisiklikler)) as ProjeDegisiklik[] : [],
    surumVar: Number(row.SurumVar) === 1,
    kullaniciAd: String(row.KullaniciAd),
    tarih: utcIso(row.TarihUtc),
  };
}

export async function listGecmis(projeId: number, params: { kullanici: string; bolumId: number; page: number; limit: number }): Promise<ProjeGecmis> {
  const pool = await requireProje(projeId);
  const limit = Math.min(100, Math.max(1, Math.trunc(params.limit) || 25));
  const bolumId = Number.isSafeInteger(params.bolumId) && params.bolumId > 0 ? params.bolumId : 0;
  let where = "WHERE ProjeID = @projeId";
  if (params.kullanici) where += " AND KullaniciAd = @kullanici";
  if (bolumId) where += " AND BolumID = @bolumId";
  const request = () => pool.request().input("projeId", projeId).input("kullanici", params.kullanici).input("bolumId", bolumId);

  const [count, katkilar] = await Promise.all([
    request().query(`SELECT COUNT(*) AS Toplam FROM PortalProjeGecmis ${where}`),
    pool.request().input("projeId", projeId)
      .query("SELECT KullaniciAd, COUNT(*) AS Adet FROM PortalProjeGecmis WHERE ProjeID = @projeId GROUP BY KullaniciAd ORDER BY Adet DESC, KullaniciAd"),
  ]);
  const total = Number(count.recordset[0]?.Toplam ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(totalPages, Math.max(1, Math.trunc(params.page) || 1));
  const rows = await request().input("offset", (page - 1) * limit).input("limit", limit)
    .query(`${GECMIS_SELECT} ${where} ORDER BY TarihUtc DESC, ID DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`);
  return {
    data: (rows.recordset as Row[]).map(mapGecmis), total, page, totalPages,
    katkilar: (katkilar.recordset as Row[]).map(row => ({ ad: String(row.KullaniciAd), adet: Number(row.Adet) })),
  };
}

/** Bir geçmiş kaydındaki bölüm sürümü ve karşılaştırma için aynı bölümün bir önceki sürümü. */
export async function getSurum(projeId: number, gecmisId: number): Promise<ProjeSurumDetay> {
  const pool = await db();
  const res = await pool.request().input("projeId", projeId).input("id", gecmisId)
    .query(`${GECMIS_SELECT.replace("SELECT ID,", "SELECT ID, Icerik,")} WHERE ID = @id AND ProjeID = @projeId AND Icerik IS NOT NULL`);
  const row = res.recordset[0] as Row | undefined;
  if (!row) throw new ProjeError("Bölüm sürümü bulunamadı.", 404);
  const onceki = await pool.request().input("projeId", projeId).input("id", gecmisId).input("bolumId", Number(row.BolumID))
    .query(`SELECT TOP 1 BolumBaslik, Icerik FROM PortalProjeGecmis
      WHERE ProjeID = @projeId AND BolumID = @bolumId AND ID < @id AND Icerik IS NOT NULL ORDER BY ID DESC`);
  const surum = (r: Row): ProjeSurum => ({ baslik: String(r.BolumBaslik ?? ""), icerik: String(r.Icerik ?? "") });
  return { kayit: mapGecmis(row), surum: surum(row), onceki: onceki.recordset[0] ? surum(onceki.recordset[0] as Row) : null };
}

/** Bölümü seçilen sürüme döndürür; bölüm silinmişse sona yeniden ekler. */
export async function restoreSurum(projeId: number, gecmisId: number, user: Kullanici): Promise<ProjeBolum> {
  const { kayit, surum } = await getSurum(projeId, gecmisId);
  return transaction(async tx => {
    await lockProje(tx, projeId);
    // Bölüm silinip geri yüklenirse yeni ID alır; eski kayıtlar yeni ID'ye taşındığından ID kilit altında yeniden okunur.
    const res = await tx.request().input("projeId", projeId).input("id", kayit.id)
      .query("SELECT BolumID FROM PortalProjeGecmis WHERE ID = @id AND ProjeID = @projeId");
    const bolumId = Number(res.recordset[0]?.BolumID);
    const eski = await findBolum(tx, projeId, bolumId);
    if (eski && eski.baslik === surum.baslik && eski.icerik === surum.icerik) throw new ProjeError("Bölüm zaten bu sürümde.");
    const bolum = eski ? await writeBolum(tx, projeId, bolumId, surum, user) : await insertBolum(tx, projeId, surum, user);
    if (!eski) {
      await tx.request().input("projeId", projeId).input("eskiId", bolumId).input("yeniId", bolum.id)
        .query("UPDATE PortalProjeGecmis SET BolumID = @yeniId WHERE ProjeID = @projeId AND BolumID = @eskiId");
    }
    await logGecmis(tx, projeId, user, { islem: "bolum-geri-yuklendi", bolum, degisiklikler: eski ? baslikDegisikligi(eski.baslik, bolum.baslik) : [] });
    return bolum;
  });
}

/** Dosya türünü uzantıya/istemciye güvenmeden ilk baytlardan belirler (SVG bilerek desteklenmez). */
function imageMime(data: Buffer): string | null {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (/^GIF8[79]a$/.test(data.toString("latin1", 0, 6))) return "image/gif";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function saveGorsel(projeId: number, file: FormDataEntryValue | null) {
  if (!(file instanceof File) || !file.size) throw new ProjeError("Görsel dosyası seçin.");
  if (file.size > PROJE_GORSEL_LIMIT) throw new ProjeError("Görsel en fazla 5 MB olabilir.");
  const data = Buffer.from(await file.arrayBuffer());
  const mime = imageMime(data);
  if (!mime) throw new ProjeError("PNG, JPEG, GIF veya WebP görseli seçin.");
  const pool = await requireProje(projeId);
  const id = randomUUID();
  await pool.request().input("id", id).input("projeId", projeId).input("mime", mime).input("dosya", data)
    .query("INSERT INTO PortalProjeGorsel (ID, ProjeID, Mime, Dosya) VALUES (@id, @projeId, @mime, @dosya)");
  return { url: `/api/projeler/gorsel/${id}` };
}

export async function readGorsel(id: string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new ProjeError("Görsel bulunamadı.", 404);
  const pool = await db();
  const res = await pool.request().input("id", id).query("SELECT Mime, Dosya FROM PortalProjeGorsel WHERE ID = @id");
  const row = res.recordset[0] as Row | undefined;
  if (!row) throw new ProjeError("Görsel bulunamadı.", 404);
  return { mime: String(row.Mime), data: row.Dosya as Buffer };
}
