import { migrationMysqlPool } from "./neonMigrationState";
import { hasMysqlConfig } from "./mysqlCompat";

/**
 * Numune başına en fazla 5 ürün fotoğrafı.
 * 1. sıra eski mekanizmada kalır (Fotograf + NumuneFotoBlob / FTP); 2–5. sıralar bu tabloda tutulur.
 */
export const NUMUNE_FOTO_MAX = 5;
export const NUMUNE_FOTO_MAX_BYTES = 8 * 1024 * 1024;

let ready: Promise<void> | undefined;
export function numuneFotoEkAvailable() { return hasMysqlConfig(); }

async function ensure() {
  if (!hasMysqlConfig()) throw new Error("Birden fazla ürün fotoğrafı için MySQL bağlantısı gerekli.");
  ready ??= (async () => {
    await migrationMysqlPool().query(`CREATE TABLE IF NOT EXISTS NumuneFotoEk (
      ID INT NOT NULL AUTO_INCREMENT PRIMARY KEY, RaporID INT NOT NULL, Sira TINYINT NOT NULL,
      MimeType VARCHAR(80) NOT NULL DEFAULT 'image/jpeg', Boyut INT NOT NULL DEFAULT 0,
      FotoData LONGBLOB NOT NULL, UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY UX_NumuneFotoEk_Rapor_Sira (RaporID, Sira)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_turkish_ci`);
  })().catch(error => { ready = undefined; throw error; });
  await ready;
}

export const validFotoSira = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= NUMUNE_FOTO_MAX;

export async function listNumuneFotoEk(raporId: number): Promise<number[]> {
  if (!hasMysqlConfig()) return [];
  await ensure();
  const [rows] = await migrationMysqlPool().query("SELECT Sira FROM NumuneFotoEk WHERE RaporID=? ORDER BY Sira", [raporId]);
  return (rows as { Sira: number }[]).map(r => Number(r.Sira));
}
export async function readNumuneFotoEk(raporId: number, sira: number): Promise<{ FotoData: Buffer; MimeType: string } | undefined> {
  await ensure();
  const [rows] = await migrationMysqlPool().query("SELECT FotoData, MimeType FROM NumuneFotoEk WHERE RaporID=? AND Sira=?", [raporId, sira]);
  return (rows as { FotoData: Buffer; MimeType: string }[])[0];
}
export async function saveNumuneFotoEk(raporId: number, sira: number, data: Buffer, mime: string) {
  await ensure();
  await migrationMysqlPool().query(`INSERT INTO NumuneFotoEk (RaporID,Sira,MimeType,Boyut,FotoData,UpdatedAt) VALUES (?,?,?,?,?,NOW())
    ON DUPLICATE KEY UPDATE MimeType=VALUES(MimeType),Boyut=VALUES(Boyut),FotoData=VALUES(FotoData),UpdatedAt=VALUES(UpdatedAt)`, [raporId, sira, mime.slice(0, 80), data.length, data]);
}
export async function deleteNumuneFotoEk(raporId: number, sira: number) {
  await ensure();
  await migrationMysqlPool().query("DELETE FROM NumuneFotoEk WHERE RaporID=? AND Sira=?", [raporId, sira]);
}
