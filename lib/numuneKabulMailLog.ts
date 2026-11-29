import { randomUUID } from "node:crypto";
import { cosmoPool } from "@/lib/db";
import { hasMysqlConfig } from "@/lib/mysqlCompat";

type Pool = Awaited<typeof cosmoPool>;
export type KabulMailLogInput = { nkrId: number; evrakNo: string; firmaAdi: string; numuneAdlari: string; alicilar: string; konu: string; gonderen: string; gonderenKullanici: string };

let ensurePromise: Promise<void> | undefined;
export async function ensureKabulMailLogTable(pool: Pool) {
  ensurePromise ??= (async () => {
    const mysql = hasMysqlConfig();
    await pool.request().query(mysql
      ? `CREATE TABLE IF NOT EXISTS NKR_KabulMailLog (
           ID BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, LogID VARCHAR(36) NOT NULL UNIQUE, NkrID INT NOT NULL,
           EvrakNo VARCHAR(100) NULL, FirmaAdi VARCHAR(255) NULL, NumuneAdlari TEXT NULL, Alicilar VARCHAR(2000) NOT NULL,
           Konu VARCHAR(300) NULL, Gonderen VARCHAR(255) NULL, GonderenKullanici VARCHAR(255) NULL,
           GonderimTarihi DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, Durum VARCHAR(30) NOT NULL,
           Aciklama VARCHAR(2000) NULL, MessageId VARCHAR(255) NULL, INDEX IX_KabulMailLog_Evrak (EvrakNo)
         ) CHARACTER SET utf8mb4 COLLATE utf8mb4_turkish_ci`
      : `IF OBJECT_ID('NKR_KabulMailLog','U') IS NULL CREATE TABLE NKR_KabulMailLog (
           ID BIGINT IDENTITY(1,1) PRIMARY KEY, LogID NVARCHAR(36) NOT NULL UNIQUE, NkrID INT NOT NULL,
           EvrakNo NVARCHAR(100) NULL, FirmaAdi NVARCHAR(255) NULL, NumuneAdlari NVARCHAR(MAX) NULL, Alicilar NVARCHAR(2000) NOT NULL,
           Konu NVARCHAR(300) NULL, Gonderen NVARCHAR(255) NULL, GonderenKullanici NVARCHAR(255) NULL,
           GonderimTarihi DATETIME NOT NULL DEFAULT GETDATE(), Durum NVARCHAR(30) NOT NULL,
           Aciklama NVARCHAR(2000) NULL, MessageId NVARCHAR(255) NULL)`);
  })().catch(error => { ensurePromise = undefined; throw error; });
  await ensurePromise;
}

export async function createKabulMailLog(pool: Pool, input: KabulMailLogInput): Promise<string> {
  await ensureKabulMailLogTable(pool);
  const logId = randomUUID();
  await pool.request().input("logId", logId).input("nkrId", input.nkrId).input("evrakNo", input.evrakNo).input("firma", input.firmaAdi.slice(0, 255))
    .input("numuneler", input.numuneAdlari).input("alicilar", input.alicilar.slice(0, 2000)).input("konu", input.konu.slice(0, 300))
    .input("gonderen", input.gonderen.slice(0, 255)).input("kullanici", input.gonderenKullanici.slice(0, 255)).input("durum", "Gönderiliyor")
    .query(`INSERT INTO NKR_KabulMailLog (LogID,NkrID,EvrakNo,FirmaAdi,NumuneAdlari,Alicilar,Konu,Gonderen,GonderenKullanici,Durum)
            VALUES (@logId,@nkrId,@evrakNo,@firma,@numuneler,@alicilar,@konu,@gonderen,@kullanici,@durum)`);
  return logId;
}
export async function finishKabulMailLog(pool: Pool, logId: string, durum: "Başarılı" | "Başarısız", aciklama: string | null, messageId?: string | null) {
  await pool.request().input("logId", logId).input("durum", durum).input("aciklama", aciklama?.slice(0, 2000) ?? null).input("messageId", messageId?.slice(0, 255) ?? null)
    .query("UPDATE NKR_KabulMailLog SET Durum=@durum, Aciklama=@aciklama, MessageId=@messageId WHERE LogID=@logId");
}
