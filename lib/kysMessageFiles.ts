import { randomUUID } from "node:crypto";
import { cosmoPool } from "@/lib/db";
import { hasMysqlConfig } from "@/lib/mysqlCompat";

export type MessageFile = { name: string; mime: string; data: Buffer };
type Database = Pick<Awaited<typeof cosmoPool>, "request">;
export const MESSAGE_FILE_LIMIT = 5 * 1024 * 1024;
const types: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", txt: "text/plain", csv: "text/csv", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", zip: "application/zip" };

export async function parseMessageFiles(entries: FormDataEntryValue[]): Promise<MessageFile[]> {
  if (entries.length > 5) throw new Error("Bir mesajda en fazla 5 dosya eklenebilir.");
  let total = 0;
  const files: MessageFile[] = [];
  for (const entry of entries) {
    if (typeof entry === "string") throw new Error("Geçersiz dosya.");
    const name = entry.name.split(/[\\/]/).pop()!.replace(/[\r\n\x00-\x1f]/g, "").slice(0, 200);
    const extension = name.split(".").pop()?.toLowerCase() || "";
    if (!types[extension]) throw new Error("PDF, Office, resim, TXT, CSV veya ZIP dosyası seçin.");
    if (!entry.size || entry.size > MESSAGE_FILE_LIMIT) throw new Error("Her dosya en fazla 5 MB olabilir ve boş olamaz.");
    total += entry.size;
    if (total > 10 * 1024 * 1024) throw new Error("Mesaj eklerinin toplamı en fazla 10 MB olabilir.");
    files.push({ name, mime: types[extension], data: Buffer.from(await entry.arrayBuffer()) });
  }
  return files;
}

export async function ensureMessageFileSchema() {
  const pool = await cosmoPool;
  await pool.request().query(hasMysqlConfig() ? `CREATE TABLE IF NOT EXISTS KysIletisimEk (
    ID VARCHAR(36) NOT NULL PRIMARY KEY, MesajID INT NOT NULL, DosyaAdi VARCHAR(200) NOT NULL,
    Mime VARCHAR(150) NOT NULL, Boyut INT NOT NULL, Dosya LONGBLOB NOT NULL,
    KEY IX_KysIletisimEk_Mesaj (MesajID)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci` : `
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME='KysIletisimEk')
    CREATE TABLE KysIletisimEk (ID NVARCHAR(36) PRIMARY KEY, MesajID INT NOT NULL,
      DosyaAdi NVARCHAR(200) NOT NULL, Mime NVARCHAR(150) NOT NULL, Boyut INT NOT NULL, Dosya VARBINARY(MAX) NOT NULL)
  `);
}

export async function saveMessageFiles(database: Database, messageId: number, files: MessageFile[]) {
  for (const file of files) {
    await database.request().input("ID", randomUUID()).input("MesajID", messageId)
      .input("DosyaAdi", file.name).input("Mime", file.mime).input("Boyut", file.data.length).input("Dosya", file.data)
      .query("INSERT INTO KysIletisimEk (ID,MesajID,DosyaAdi,Mime,Boyut,Dosya) VALUES (@ID,@MesajID,@DosyaAdi,@Mime,@Boyut,@Dosya)");
  }
}

export async function messageFileMetadata(userId: string) {
  const pool = await cosmoPool;
  const result = await pool.request().input("UserID", userId).query(`
    SELECT e.ID,e.MesajID,e.DosyaAdi,e.Mime,e.Boyut FROM KysIletisimEk e
    INNER JOIN KysIletisim i ON i.ID=e.MesajID AND i.Tur='Mesaj'
    WHERE EXISTS (SELECT 1 FROM KysIletisimKatilimci k WHERE k.KonusmaID=COALESCE(i.KonusmaID,i.ID) AND k.KullaniciID=@UserID)
  `);
  return result.recordset.map(row => ({ id: String(row.ID), mesajId: Number(row.MesajID), name: String(row.DosyaAdi), mime: String(row.Mime), size: Number(row.Boyut) }));
}

export async function readMessageFile(id: string, userId: string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) return null;
  const pool = await cosmoPool;
  const result = await pool.request().input("ID", id).input("UserID", userId).query(`
    SELECT TOP 1 e.DosyaAdi,e.Mime,e.Dosya FROM KysIletisimEk e
    INNER JOIN KysIletisim i ON i.ID=e.MesajID AND i.Tur='Mesaj'
    WHERE e.ID=@ID AND EXISTS (SELECT 1 FROM KysIletisimKatilimci k
      WHERE k.KonusmaID=COALESCE(i.KonusmaID,i.ID) AND k.KullaniciID=@UserID)
  `);
  const file = result.recordset[0];
  return file ? { name: String(file.DosyaAdi), mime: String(file.Mime), data: Buffer.from(file.Dosya) } : null;
}
