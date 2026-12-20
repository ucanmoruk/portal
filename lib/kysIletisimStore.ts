/* eslint-disable @typescript-eslint/no-explicit-any */
import { pendingMessageNotifications } from "@/lib/kysMessageReply";
import { cosmoPool } from "@/lib/db";
import { hasMysqlConfig } from "@/lib/mysqlCompat";
import { recurringTaskDates, TASK_CATEGORIES, taskCheckpoints, normalizeTaskStatus, isMultiDayTask } from "@/lib/kysTaskPlanning";
import { randomUUID } from "node:crypto";
import { ensureMessageFileSchema, messageFileMetadata, saveMessageFiles, type MessageFile } from "@/lib/kysMessageFiles";

type User = { userId: string; userName: string };
type Row = Record<string, any>;
let ready: Promise<void> | null = null;
const text = (value: unknown) => String(value ?? "").trim();
const number = (row: Row, key: string) => Number(row[key] ?? row[key.toLowerCase()] ?? 0);
const string = (row: Row, key: string) => String(row[key] ?? row[key.toLowerCase()] ?? "");
const date = (value: unknown) => value instanceof Date ? value.toISOString() : value ? String(value) : null;

export async function ensureKysIletisimSchema() {
  if (!ready) ready = createSchema().catch(error => { ready = null; throw error; });
  return ready;
}

async function createSchema() {
  const pool = await cosmoPool;
  if (hasMysqlConfig()) {
    await pool.request().query(`CREATE TABLE IF NOT EXISTS KysIletisim (
      ID INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Tur VARCHAR(20) NOT NULL, Baslik VARCHAR(220) NOT NULL,
      Icerik TEXT NULL, OlusturanID VARCHAR(80) NOT NULL, OlusturanAd VARCHAR(160) NOT NULL,
      AliciID VARCHAR(80) NULL, AliciAd VARCHAR(160) NULL, KonusmaID INT NULL,
      Durum VARCHAR(30) NOT NULL DEFAULT 'Aktif', TerminTarihi DATE NULL, BaslangicTarihi DATE NULL, BitisTarihi DATE NULL, Kategori VARCHAR(30) NULL,
      CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY IX_KysIletisim_Alici (AliciID), KEY IX_KysIletisim_Konusma (KonusmaID), KEY IX_KysIletisim_Tur (Tur)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci`);
    await pool.request().query("ALTER TABLE KysIletisim ADD COLUMN IF NOT EXISTS AraKontrolTarihleri TEXT NULL");
    await pool.request().query("ALTER TABLE KysIletisim ADD COLUMN IF NOT EXISTS Kategori VARCHAR(30) NULL");
    await pool.request().query("ALTER TABLE KysIletisim ADD COLUMN IF NOT EXISTS BaslangicTarihi DATE NULL, ADD COLUMN IF NOT EXISTS BitisTarihi DATE NULL");
    await pool.request().query(`CREATE TABLE IF NOT EXISTS KysIletisimOkuma (
      ID INT NOT NULL AUTO_INCREMENT PRIMARY KEY, IcerikID INT NOT NULL, KullaniciID VARCHAR(80) NOT NULL,
      OkunduAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY UX_KysIletisimOkuma (IcerikID,KullaniciID)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci`);
    await pool.request().query(`CREATE TABLE IF NOT EXISTS KysIletisimGorevLog (
      ID INT NOT NULL AUTO_INCREMENT PRIMARY KEY, GorevID INT NOT NULL, Durum VARCHAR(30) NOT NULL,
      KullaniciID VARCHAR(80) NOT NULL, KullaniciAd VARCHAR(160) NOT NULL, CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY IX_KysIletisimGorevLog_Gorev (GorevID)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci`);
    await pool.request().query(`CREATE TABLE IF NOT EXISTS KysIletisimKatilimci (
      ID INT NOT NULL AUTO_INCREMENT PRIMARY KEY, KonusmaID INT NOT NULL, KullaniciID VARCHAR(80) NOT NULL,
      KullaniciAd VARCHAR(160) NOT NULL, CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY UX_KysIletisimKatilimci (KonusmaID,KullaniciID), KEY IX_KysIletisimKatilimci_Kullanici (KullaniciID)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci`);
    await pool.request().query(`CREATE TABLE IF NOT EXISTS KysIletisimArsiv (
      KonusmaID INT NOT NULL, KullaniciID VARCHAR(80) NOT NULL, CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (KonusmaID,KullaniciID)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci`);
    await pool.request().query(`INSERT IGNORE INTO KysIletisimKatilimci (KonusmaID,KullaniciID,KullaniciAd)
      SELECT DISTINCT COALESCE(KonusmaID,ID),OlusturanID,OlusturanAd FROM KysIletisim WHERE Tur='Mesaj' AND OlusturanID<>''`);
    await pool.request().query(`INSERT IGNORE INTO KysIletisimKatilimci (KonusmaID,KullaniciID,KullaniciAd)
      SELECT DISTINCT COALESCE(KonusmaID,ID),AliciID,AliciAd FROM KysIletisim WHERE Tur='Mesaj' AND AliciID IS NOT NULL AND AliciID<>''`);
    await pool.request().query("ALTER TABLE KysIletisim ADD COLUMN IF NOT EXISTS BildirimAnahtari VARCHAR(220) NULL");
    await pool.request().query("CREATE UNIQUE INDEX IF NOT EXISTS UX_KysIletisim_Bildirim ON KysIletisim (BildirimAnahtari)");
  } else {
    await pool.request().query(`IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME='KysIletisim') CREATE TABLE KysIletisim (
      ID INT IDENTITY(1,1) PRIMARY KEY, Tur NVARCHAR(20) NOT NULL, Baslik NVARCHAR(220) NOT NULL, Icerik NVARCHAR(MAX) NULL,
      OlusturanID NVARCHAR(80) NOT NULL, OlusturanAd NVARCHAR(160) NOT NULL, AliciID NVARCHAR(80) NULL, AliciAd NVARCHAR(160) NULL,
      KonusmaID INT NULL, Durum NVARCHAR(30) NOT NULL DEFAULT 'Aktif', TerminTarihi DATE NULL, BaslangicTarihi DATE NULL, BitisTarihi DATE NULL,
      CreatedAt DATETIME NOT NULL DEFAULT GETDATE(), UpdatedAt DATETIME NOT NULL DEFAULT GETDATE())`);
    await pool.request().query("IF COL_LENGTH('KysIletisim', 'Kategori') IS NULL ALTER TABLE KysIletisim ADD Kategori NVARCHAR(30) NULL");
    await pool.request().query("IF COL_LENGTH('KysIletisim', 'BaslangicTarihi') IS NULL ALTER TABLE KysIletisim ADD BaslangicTarihi DATE NULL; IF COL_LENGTH('KysIletisim', 'BitisTarihi') IS NULL ALTER TABLE KysIletisim ADD BitisTarihi DATE NULL;");
    await pool.request().query(`IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME='KysIletisimOkuma') CREATE TABLE KysIletisimOkuma (
      ID INT IDENTITY(1,1) PRIMARY KEY, IcerikID INT NOT NULL, KullaniciID NVARCHAR(80) NOT NULL, OkunduAt DATETIME NOT NULL DEFAULT GETDATE(),
      CONSTRAINT UX_KysIletisimOkuma UNIQUE (IcerikID,KullaniciID))`);
    await pool.request().query(`IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME='KysIletisimGorevLog') CREATE TABLE KysIletisimGorevLog (
      ID INT IDENTITY(1,1) PRIMARY KEY, GorevID INT NOT NULL, Durum NVARCHAR(30) NOT NULL, KullaniciID NVARCHAR(80) NOT NULL,
      KullaniciAd NVARCHAR(160) NOT NULL, CreatedAt DATETIME NOT NULL DEFAULT GETDATE())`);
    await pool.request().query(`IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME='KysIletisimKatilimci') CREATE TABLE KysIletisimKatilimci (
      ID INT IDENTITY(1,1) PRIMARY KEY, KonusmaID INT NOT NULL, KullaniciID NVARCHAR(80) NOT NULL,
      KullaniciAd NVARCHAR(160) NOT NULL, CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
      CONSTRAINT UX_KysIletisimKatilimci UNIQUE (KonusmaID,KullaniciID))`);
    await pool.request().query(`IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME='KysIletisimArsiv') CREATE TABLE KysIletisimArsiv (
      KonusmaID INT NOT NULL, KullaniciID NVARCHAR(80) NOT NULL, CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
      CONSTRAINT PK_KysIletisimArsiv PRIMARY KEY (KonusmaID,KullaniciID))`);
    await pool.request().query(`INSERT INTO KysIletisimKatilimci (KonusmaID,KullaniciID,KullaniciAd)
      SELECT DISTINCT COALESCE(i.KonusmaID,i.ID),i.OlusturanID,i.OlusturanAd FROM KysIletisim i
      WHERE i.Tur='Mesaj' AND i.OlusturanID<>'' AND NOT EXISTS (SELECT 1 FROM KysIletisimKatilimci k WHERE k.KonusmaID=COALESCE(i.KonusmaID,i.ID) AND k.KullaniciID=i.OlusturanID)`);
    await pool.request().query(`INSERT INTO KysIletisimKatilimci (KonusmaID,KullaniciID,KullaniciAd)
      SELECT DISTINCT COALESCE(i.KonusmaID,i.ID),i.AliciID,i.AliciAd FROM KysIletisim i
      WHERE i.Tur='Mesaj' AND i.AliciID IS NOT NULL AND i.AliciID<>'' AND NOT EXISTS (SELECT 1 FROM KysIletisimKatilimci k WHERE k.KonusmaID=COALESCE(i.KonusmaID,i.ID) AND k.KullaniciID=i.AliciID)`);
  }
  if (!hasMysqlConfig()) {
    await pool.request().query("IF COL_LENGTH('KysIletisim', 'AraKontrolTarihleri') IS NULL ALTER TABLE KysIletisim ADD AraKontrolTarihleri NVARCHAR(MAX) NULL");
    await pool.request().query("IF COL_LENGTH('KysIletisim', 'BildirimAnahtari') IS NULL ALTER TABLE KysIletisim ADD BildirimAnahtari NVARCHAR(220) NULL");
    await pool.request().query("IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='UX_KysIletisim_Bildirim') CREATE UNIQUE INDEX UX_KysIletisim_Bildirim ON KysIletisim (BildirimAnahtari) WHERE BildirimAnahtari IS NOT NULL");
  }
  await ensureMessageFileSchema();
}

function storedCheckpoints(row: Row): string[] {
  try { const value = JSON.parse(string(row, "AraKontrolTarihleri") || "[]"); return Array.isArray(value) ? value.filter((day): day is string => typeof day === "string") : []; } catch { return []; }
}
function mapItem(row: Row) {
  return { id:number(row,"ID"), tur:string(row,"Tur"), baslik:string(row,"Baslik"), icerik:string(row,"Icerik"),
    olusturanId:string(row,"OlusturanID"), olusturanAd:string(row,"OlusturanAd"), aliciId:string(row,"AliciID"), aliciAd:string(row,"AliciAd"),
    konusmaId:row.KonusmaID==null?null:number(row,"KonusmaID"), durum:string(row,"Tur")==="Görev"?normalizeTaskStatus(string(row,"Durum")):string(row,"Durum"), araKontrolTarihleri:storedCheckpoints(row), terminTarihi:date(row.TerminTarihi), kategori:string(row,"Kategori")||null,
    gunluk: /^(gunluk|haftalik|aylik):/.test(string(row,"BildirimAnahtari")), baslangicTarihi:date(row.BaslangicTarihi), bitisTarihi:date(row.BitisTarihi),
    createdAt:date(row.CreatedAt), updatedAt:date(row.UpdatedAt), okundu:Boolean(number(row,"Okundu")) };
}

export async function listKysIletisim(user: User, includeDetails = true) {
  await ensureKysIletisimSchema(); const pool=await cosmoPool;
  const res=await pool.request().input("UserID",user.userId).query(`SELECT i.*,CASE WHEN o.ID IS NULL THEN 0 ELSE 1 END AS Okundu
    FROM KysIletisim i LEFT JOIN KysIletisimOkuma o ON o.IcerikID=i.ID AND o.KullaniciID=@UserID
    WHERE i.Tur='Duyuru' OR (i.Tur NOT IN ('Görev Yorumu','Termin Hatırlatma') AND (i.OlusturanID=@UserID OR i.AliciID=@UserID))
      OR (i.Tur='Görev Yorumu' AND EXISTS (SELECT 1 FROM KysIletisim t WHERE t.ID=i.KonusmaID AND t.Tur='Görev' AND (t.OlusturanID=@UserID OR t.AliciID=@UserID)))
      OR (i.Tur='Mesaj' AND EXISTS (SELECT 1 FROM KysIletisimKatilimci k WHERE k.KonusmaID=COALESCE(i.KonusmaID,i.ID) AND k.KullaniciID=@UserID))
    ORDER BY i.CreatedAt DESC`);
  const files = includeDetails ? await messageFileMetadata(user.userId) : [];
  const items=res.recordset.map(row => ({ ...mapItem(row), ekler: files.filter(file => file.mesajId === number(row,"ID")) }));
  const readRows=includeDetails ? await pool.request().query(`SELECT IcerikID,KullaniciID,OkunduAt FROM KysIletisimOkuma ORDER BY OkunduAt ASC`) : { recordset: [] };
  const readsByItem=new Map<number,Array<{kullaniciId:string;okunduAt:string|null}>>();
  for(const row of readRows.recordset){const id=number(row,"IcerikID");const list=readsByItem.get(id)||[];list.push({kullaniciId:string(row,"KullaniciID"),okunduAt:date(row.OkunduAt)});readsByItem.set(id,list);}
  const logs=includeDetails ? await pool.request().query(`SELECT GorevID,Durum,KullaniciAd,CreatedAt FROM KysIletisimGorevLog ORDER BY CreatedAt ASC`) : { recordset: [] };
  const logByTask=new Map<number,any[]>();
  for(const row of logs.recordset){const id=number(row,"GorevID");const list=logByTask.get(id)||[];list.push({durum:string(row,"Durum"),kullaniciAd:string(row,"KullaniciAd"),createdAt:date(row.CreatedAt)});logByTask.set(id,list);}
  const comments=items.filter(item=>item.tur==="Görev Yorumu");
  const messages=items.filter((item:any)=>item.tur==="Mesaj");
  const participantRows=await pool.request().query("SELECT KonusmaID,KullaniciID,KullaniciAd FROM KysIletisimKatilimci ORDER BY ID");
  const participantsByThread=new Map<number,Array<{id:string;ad:string}>>();
  for(const row of participantRows.recordset){const id=number(row,"KonusmaID");const list=participantsByThread.get(id)||[];list.push({id:string(row,"KullaniciID"),ad:string(row,"KullaniciAd")});participantsByThread.set(id,list);}
  const archived=(await pool.request().input("UserID",user.userId).query("SELECT KonusmaID FROM KysIletisimArsiv WHERE KullaniciID=@UserID")).recordset.map((row:Row)=>number(row,"KonusmaID"));
  const archivedSet=new Set(archived);
  const allThreads=Array.from(new Set(messages.map((item:any)=>item.konusmaId||item.id))).map(id=>({id,durum:messages.find(item=>item.id===id)?.durum||'Aktif',participants:participantsByThread.get(Number(id))||[],messages:messages.filter((item:any)=>(item.konusmaId||item.id)===id).sort((a:any,b:any)=>String(a.createdAt).localeCompare(String(b.createdAt)) || a.id-b.id)})).sort((a,b)=>String(b.messages.at(-1)?.createdAt).localeCompare(String(a.messages.at(-1)?.createdAt)));
  return {duyurular:items.filter((item:any)=>item.tur==="Duyuru").map((item:any)=>({...item,okuyanlar:readsByItem.get(item.id)||[]})),mesajlar:allThreads.filter(thread=>!archivedSet.has(Number(thread.id))),arsivMesajlar:allThreads.filter(thread=>archivedSet.has(Number(thread.id))),gorevler:items.filter((item:any)=>item.tur==="Görev").map((item:any)=>({...item,akış:logByTask.get(item.id)||[],yorumlar:comments.filter(comment=>comment.konusmaId===item.id).reverse()}))};
}

export async function createKysIletisim(input:Record<string,unknown>,user:User,files:MessageFile[]=[]){
  await ensureKysIletisimSchema(); const tur=text(input.tur); const baslik=text(input.baslik); const icerik=text(input.icerik);
  if(!["Duyuru","Mesaj","Görev"].includes(tur))throw new Error("Geçersiz iletişim türü."); if(!baslik)throw new Error("Başlık zorunludur."); if(!icerik&&!(tur==="Mesaj"&&files.length))throw new Error("İçerik zorunludur.");
  if (files.length && tur !== "Mesaj") throw new Error("Dosya ekleri yalnızca mesajlarda kullanılabilir.");
  const ids=Array.isArray(input.aliciIds)?input.aliciIds.map(text).filter(Boolean):[text(input.aliciId)].filter(Boolean);
  const names=Array.isArray(input.aliciAdlar)?input.aliciAdlar.map(text):[text(input.aliciAd)];
  if(tur!=="Duyuru"&&!ids.length)throw new Error("Alıcı seçilmelidir.");
  const recipients=tur==="Duyuru"?[{id:null,name:null}]:ids.map((id,index)=>({id,name:names[index]||id})); const created:number[]=[]; const pool=await cosmoPool;
  if(tur==="Mesaj"){
    const tx=await pool.transaction(); await tx.begin();
    try {
    const recipientNames=recipients.map(recipient=>recipient.name).filter(Boolean).join(", ");
    const result=await tx.request().input("Baslik",baslik.slice(0,220)).input("Icerik",icerik).input("OlusturanID",user.userId).input("OlusturanAd",user.userName).input("AliciID",recipients[0]?.id||null).input("AliciAd",recipientNames||null)
      .query("INSERT INTO KysIletisim (Tur,Baslik,Icerik,OlusturanID,OlusturanAd,AliciID,AliciAd,Durum) OUTPUT INSERTED.ID VALUES ('Mesaj',@Baslik,@Icerik,@OlusturanID,@OlusturanAd,@AliciID,@AliciAd,'Aktif')");
    const threadId=Number(result.recordset[0]?.ID);await tx.request().input("ID",threadId).query("UPDATE KysIletisim SET KonusmaID=@ID WHERE ID=@ID");
    const participants=[{id:user.userId,name:user.userName},...recipients];
    for(const participant of participants){if(!participant.id)continue;await tx.request().input("ThreadID",threadId).input("UserID",participant.id).input("UserName",participant.name||participant.id).query(hasMysqlConfig()?"INSERT IGNORE INTO KysIletisimKatilimci (KonusmaID,KullaniciID,KullaniciAd) VALUES (@ThreadID,@UserID,@UserName)":"IF NOT EXISTS (SELECT 1 FROM KysIletisimKatilimci WHERE KonusmaID=@ThreadID AND KullaniciID=@UserID) INSERT INTO KysIletisimKatilimci (KonusmaID,KullaniciID,KullaniciAd) VALUES (@ThreadID,@UserID,@UserName)");}
    await saveMessageFiles(tx,threadId,files);
    await tx.commit();
    return {id:threadId,ids:[threadId]};
    } catch(error) { await tx.rollback(); throw error; }
  }
  const kategori=text(input.kategori);if(tur==="Görev"&&!TASK_CATEGORIES.includes(kategori))throw new Error("Görev kategorisi seçilmelidir.");
  const baslangic=text(input.baslangicTarihi);const bitis=text(input.bitisTarihi);
  if (tur === "Görev" && text(input.tekrar) && !["yok", "gunluk", "haftalik", "aylik"].includes(text(input.tekrar))) throw new Error("Geçersiz tekrar seçeneği.");
  if (tur === "Görev" && ["gunluk", "haftalik", "aylik"].includes(text(input.tekrar))) {
    const dates = recurringTaskDates(baslangic, input.gunSayisi, text(input.tekrar));
    const targets = [...new Map(recipients.map(recipient => [recipient.id, recipient])).values()];
    if (targets.length * dates.length > 2000) throw new Error("Bir işlemde en fazla 2000 görev planlanabilir.");
    const checkpoints = taskCheckpoints(input.araKontrolTarihleri, baslangic, baslangic);
    const series = randomUUID();
    const tx = await pool.transaction(); await tx.begin();
    try {
      for (const day of dates) for (const recipient of targets) {
        const result = await tx.request().input("Baslik", baslik.slice(0,220)).input("Icerik", icerik)
          .input("OlusturanID", user.userId).input("OlusturanAd", user.userName).input("AliciID", recipient.id).input("AliciAd", recipient.name)
          .input("Kontroller", JSON.stringify(checkpoints.length ? [day] : [])).input("Gun", day).input("Kategori", kategori).input("Key", `${text(input.tekrar)}:${series}:${recipient.id}:${day}`)
          .query("INSERT INTO KysIletisim (Tur,Baslik,Icerik,OlusturanID,OlusturanAd,AliciID,AliciAd,Durum,TerminTarihi,BaslangicTarihi,BitisTarihi,Kategori,BildirimAnahtari,AraKontrolTarihleri) OUTPUT INSERTED.ID VALUES ('Görev',@Baslik,@Icerik,@OlusturanID,@OlusturanAd,@AliciID,@AliciAd,'Başladı',@Gun,@Gun,@Gun,@Kategori,@Key,@Kontroller)");
        const id = Number(result.recordset[0]?.ID); created.push(id);
        await tx.request().input("ID",id).input("UserID",user.userId).input("UserName",user.userName).query("INSERT INTO KysIletisimGorevLog (GorevID,Durum,KullaniciID,KullaniciAd) VALUES (@ID,'Başladı',@UserID,@UserName)");
      }
      await tx.commit(); return { id: created[0], ids: created };
    } catch (error) { await tx.rollback(); throw error; }
  }
  if(tur==="Görev"&&(!baslangic||!bitis))throw new Error("Görev için başlama ve bitiş tarihleri zorunludur.");
  if(tur==="Görev"&&bitis<baslangic)throw new Error("Bitiş tarihi başlama tarihinden önce olamaz.");
  const checkpoints = tur === "Görev" ? taskCheckpoints(input.araKontrolTarihleri, baslangic, bitis) : [];
  for(const recipient of recipients){const result=await pool.request().input("Kontroller",JSON.stringify(checkpoints)).input("Tur",tur).input("Baslik",baslik.slice(0,220)).input("Icerik",icerik)
    .input("OlusturanID",user.userId).input("OlusturanAd",user.userName).input("AliciID",recipient.id).input("AliciAd",recipient.name).input("Termin",tur==="Görev"?bitis:text(input.terminTarihi)||null).input("Baslangic",tur==="Görev"?baslangic:null).input("Bitis",tur==="Görev"?bitis:null).input("Kategori",tur==="Görev"?kategori:null)
    .query(`INSERT INTO KysIletisim (Tur,Baslik,Icerik,OlusturanID,OlusturanAd,AliciID,AliciAd,Durum,TerminTarihi,BaslangicTarihi,BitisTarihi,Kategori,AraKontrolTarihleri) OUTPUT INSERTED.ID VALUES (@Tur,@Baslik,@Icerik,@OlusturanID,@OlusturanAd,@AliciID,@AliciAd,${tur==="Görev"?"'Başladı'":"'Aktif'"},@Termin,@Baslangic,@Bitis,@Kategori,@Kontroller)`);
   const id=Number(result.recordset[0]?.ID);created.push(id);if(tur==="Görev")await pool.request().input("ID",id).input("UserID",user.userId).input("UserName",user.userName).query("INSERT INTO KysIletisimGorevLog (GorevID,Durum,KullaniciID,KullaniciAd) VALUES (@ID,'Başladı',@UserID,@UserName)");}
  return {id:created[0],ids:created};
}

export async function replyKysMesaj(threadId:number,icerik:string,user:User,files:MessageFile[]=[]){
  await ensureKysIletisimSchema(); if(!text(icerik)&&!files.length)throw new Error("Yanıt boş olamaz."); const pool=await cosmoPool;
  const root=(await pool.request().input("ID",threadId).query("SELECT TOP 1 * FROM KysIletisim WHERE KonusmaID=@ID AND Tur='Mesaj' ORDER BY ID ASC")).recordset[0]; if(!root)throw new Error("Konuşma bulunamadı.");
  const participant=(await pool.request().input("ThreadID",threadId).input("UserID",user.userId).query("SELECT TOP 1 ID FROM KysIletisimKatilimci WHERE KonusmaID=@ThreadID AND KullaniciID=@UserID")).recordset[0];
  if(!participant&&![string(root,"OlusturanID"),string(root,"AliciID")].includes(user.userId))throw new Error("Bu konuşmaya erişiminiz yok.");
  const others=(await pool.request().input("ThreadID",threadId).input("UserID",user.userId).query("SELECT KullaniciAd FROM KysIletisimKatilimci WHERE KonusmaID=@ThreadID AND KullaniciID<>@UserID ORDER BY ID")).recordset.map((row:Row)=>string(row,"KullaniciAd")).join(", ");
  const tx=await pool.transaction(); await tx.begin();
  try {
    await tx.request().input("ThreadID",threadId).query("UPDATE KysIletisim SET Durum='Aktif',UpdatedAt=GETDATE() WHERE ID=@ThreadID AND Tur='Mesaj'");
    const result=await tx.request().input("Baslik",string(root,"Baslik")).input("Icerik",text(icerik)).input("OlusturanID",user.userId).input("OlusturanAd",user.userName).input("AliciID",null).input("AliciAd",others).input("ThreadID",threadId)
      .query("INSERT INTO KysIletisim (Tur,Baslik,Icerik,OlusturanID,OlusturanAd,AliciID,AliciAd,KonusmaID,Durum) OUTPUT INSERTED.ID VALUES ('Mesaj',@Baslik,@Icerik,@OlusturanID,@OlusturanAd,@AliciID,@AliciAd,@ThreadID,'Aktif')");
    await saveMessageFiles(tx,Number(result.recordset[0]?.ID),files);
    await tx.request().input("ThreadID",threadId).query("DELETE FROM KysIletisimArsiv WHERE KonusmaID=@ThreadID");
    await tx.commit();
  } catch(error) { await tx.rollback(); throw error; }
}

export async function completeKysMesaj(threadId:number,user:User){
  await ensureKysIletisimSchema();const pool=await cosmoPool;
  const allowed=(await pool.request().input("ThreadID",threadId).input("UserID",user.userId).query("SELECT TOP 1 ID FROM KysIletisimKatilimci WHERE KonusmaID=@ThreadID AND KullaniciID=@UserID")).recordset[0];
  if(!allowed)throw new Error("Bu konuşmaya erişiminiz yok.");
  await pool.request().input("ThreadID",threadId).query("UPDATE KysIletisim SET Durum='Tamamlandı',UpdatedAt=GETDATE() WHERE ID=@ThreadID AND Tur='Mesaj'");
}

export async function archiveKysMesaj(threadId:number,user:User){await ensureKysIletisimSchema();const pool=await cosmoPool;const allowed=(await pool.request().input("ThreadID",threadId).input("UserID",user.userId).query("SELECT TOP 1 ID FROM KysIletisimKatilimci WHERE KonusmaID=@ThreadID AND KullaniciID=@UserID")).recordset[0];if(!allowed)throw new Error("Bu konuşmaya erişiminiz yok.");await pool.request().input("ThreadID",threadId).input("UserID",user.userId).query(hasMysqlConfig()?"INSERT IGNORE INTO KysIletisimArsiv (KonusmaID,KullaniciID) VALUES (@ThreadID,@UserID)":"IF NOT EXISTS (SELECT 1 FROM KysIletisimArsiv WHERE KonusmaID=@ThreadID AND KullaniciID=@UserID) INSERT INTO KysIletisimArsiv (KonusmaID,KullaniciID) VALUES (@ThreadID,@UserID)");}

export async function unarchiveKysMesaj(threadId:number,user:User){await ensureKysIletisimSchema();const pool=await cosmoPool;const allowed=(await pool.request().input("ThreadID",threadId).input("UserID",user.userId).query("SELECT TOP 1 ID FROM KysIletisimKatilimci WHERE KonusmaID=@ThreadID AND KullaniciID=@UserID")).recordset[0];if(!allowed)throw new Error("Bu konuşmaya erişiminiz yok.");await pool.request().input("ThreadID",threadId).input("UserID",user.userId).query("DELETE FROM KysIletisimArsiv WHERE KonusmaID=@ThreadID AND KullaniciID=@UserID");}

export async function markKysIletisimRead(id:number,user:User){
  await ensureKysIletisimSchema();const pool=await cosmoPool;
  const item=(await pool.request().input("ID",id).query("SELECT TOP 1 Tur,OlusturanID,AliciID,KonusmaID FROM KysIletisim WHERE ID=@ID")).recordset[0];
  if(!item)throw new Error("Bildirim bulunamadı.");
  if(string(item,"Tur")!=="Duyuru"&&![string(item,"OlusturanID"),string(item,"AliciID")].includes(user.userId)){
    const allowed=string(item,"Tur")==="Mesaj"&&(await pool.request().input("ThreadID",number(item,"KonusmaID")||id).input("UserID",user.userId).query("SELECT TOP 1 ID FROM KysIletisimKatilimci WHERE KonusmaID=@ThreadID AND KullaniciID=@UserID")).recordset[0];
    if(!allowed)throw new Error("Bu bildirime erişiminiz yok.");
  }
  await pool.request().input("ID",id).input("UserID",user.userId).query(hasMysqlConfig()?"INSERT IGNORE INTO KysIletisimOkuma (IcerikID,KullaniciID) VALUES (@ID,@UserID)":"IF NOT EXISTS (SELECT 1 FROM KysIletisimOkuma WHERE IcerikID=@ID AND KullaniciID=@UserID) INSERT INTO KysIletisimOkuma (IcerikID,KullaniciID) VALUES (@ID,@UserID)");
}
export async function markAllKysIletisimRead(user:User){await ensureKysIletisimSchema();const pool=await cosmoPool;const visible="(i.Tur='Duyuru' AND i.OlusturanID<>@UserID) OR i.AliciID=@UserID OR (i.Tur='Mesaj' AND i.OlusturanID<>@UserID AND EXISTS (SELECT 1 FROM KysIletisimKatilimci k WHERE k.KonusmaID=COALESCE(i.KonusmaID,i.ID) AND k.KullaniciID=@UserID))";await pool.request().input("UserID",user.userId).input("Today",new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"})).query(hasMysqlConfig()?`INSERT IGNORE INTO KysIletisimOkuma (IcerikID,KullaniciID) SELECT i.ID,@UserID FROM KysIletisim i WHERE (${visible}) AND (i.BildirimAnahtari IS NULL OR (i.BildirimAnahtari NOT LIKE 'gunluk:%' AND i.BildirimAnahtari NOT LIKE 'haftalik:%' AND i.BildirimAnahtari NOT LIKE 'aylik:%') OR i.BaslangicTarihi<=@Today)`:`INSERT INTO KysIletisimOkuma (IcerikID,KullaniciID) SELECT i.ID,@UserID FROM KysIletisim i WHERE (${visible}) AND (i.BildirimAnahtari IS NULL OR (i.BildirimAnahtari NOT LIKE 'gunluk:%' AND i.BildirimAnahtari NOT LIKE 'haftalik:%' AND i.BildirimAnahtari NOT LIKE 'aylik:%') OR i.BaslangicTarihi<=@Today) AND NOT EXISTS (SELECT 1 FROM KysIletisimOkuma o WHERE o.IcerikID=i.ID AND o.KullaniciID=@UserID)`);}

export async function updateKysGorev(id:number,durum:string,user:User){
  await ensureKysIletisimSchema();
  if(!["Devam Ediyor","Başladı","Tamamlandı"].includes(durum))throw new Error("Geçersiz görev durumu.");
  const pool=await cosmoPool;
  const row=(await pool.request().input("ID",id).query("SELECT * FROM KysIletisim WHERE ID=@ID AND Tur='Görev'")).recordset[0];
  if(!row)throw new Error("Görev bulunamadı.");
  const current=string(row,"Durum");
  if(string(row,"AliciID")!==user.userId && !(durum==="Tamamlandı"&&string(row,"OlusturanID")===user.userId))throw new Error("Bu işlemi yalnızca görevin atandığı kişi yapabilir.");
  if(current===durum)return;
  const normalized = normalizeTaskStatus(current);
  if (normalized === "Tamamlandı") throw new Error("Tamamlanan görev değiştirilemez.");
  if (durum === "Devam Ediyor" && !isMultiDayTask({baslangicTarihi:date(row.BaslangicTarihi),bitisTarihi:date(row.BitisTarihi),terminTarihi:date(row.TerminTarihi)})) throw new Error("Devam Ediyor yalnızca bir günden uzun görevlerde kullanılabilir.");
  const tx=await pool.transaction();await tx.begin();
  try {
    const result=await tx.request().input("ID",id).input("Durum",durum).input("Onceki",current).query("UPDATE KysIletisim SET Durum=@Durum,UpdatedAt=GETDATE() WHERE ID=@ID AND Durum=@Onceki");
    if(!result.rowsAffected[0])throw new Error("Görev değişti. Sayfayı yenileyin.");
    await tx.request().input("ID",id).input("Durum",durum).input("UserID",user.userId).input("UserName",user.userName).query("INSERT INTO KysIletisimGorevLog (GorevID,Durum,KullaniciID,KullaniciAd) VALUES (@ID,@Durum,@UserID,@UserName)");
    await tx.commit();
  }catch(error){await tx.rollback();throw error;}
}

export async function commentKysGorev(id:number,icerik:string,user:User){
  await ensureKysIletisimSchema();
  if(!text(icerik)||text(icerik).length>5000)throw new Error("Yorum 1–5000 karakter olmalıdır.");
  const pool=await cosmoPool;
  const row=(await pool.request().input("ID",id).query("SELECT * FROM KysIletisim WHERE ID=@ID AND Tur='Görev'")).recordset[0];
  if(!row||![string(row,"AliciID"),string(row,"OlusturanID")].includes(user.userId))throw new Error("Bu göreve yorum ekleme yetkiniz yok.");
  const receiver=string(row,"AliciID")===user.userId?string(row,"OlusturanID"):string(row,"AliciID");
  await pool.request().input("ID",id).input("Baslik",string(row,"Baslik")).input("Icerik",text(icerik)).input("UserID",user.userId).input("UserName",user.userName).input("AliciID",receiver)
    .query("INSERT INTO KysIletisim (Tur,Baslik,Icerik,OlusturanID,OlusturanAd,AliciID,KonusmaID,Durum) VALUES ('Görev Yorumu',@Baslik,@Icerik,@UserID,@UserName,@AliciID,@ID,'Aktif')");
}

export async function updateKysGorevDetails(id:number,input:Record<string,unknown>,user:User){
  await ensureKysIletisimSchema();const pool=await cosmoPool;
  const row=(await pool.request().input("ID",id).query("SELECT TOP 1 * FROM KysIletisim WHERE ID=@ID AND Tur='Görev'")).recordset[0];
  if(!row)throw new Error("Görev bulunamadı.");
  if(string(row,"OlusturanID")!==user.userId)throw new Error("Görevi yalnızca atayan kişi düzenleyebilir.");
  if(string(row,"Durum")==="Tamamlandı")throw new Error("Tamamlanan görevler düzenlenemez.");
  const baslik=text(input.baslik);const icerik=text(input.icerik);const aliciId=text(input.aliciId);const aliciAd=text(input.aliciAd);const baslangic=text(input.baslangicTarihi);const bitis=text(input.bitisTarihi);const termin=bitis||text(input.terminTarihi);const kategori=text(input.kategori);
  if(!baslik||!icerik||!aliciId||!baslangic||!bitis)throw new Error("Başlık, içerik, alıcı, başlama ve bitiş tarihleri zorunludur.");
  if(bitis<baslangic)throw new Error("Bitiş tarihi başlama tarihinden önce olamaz.");
  if(!TASK_CATEGORIES.includes(kategori))throw new Error("Görev kategorisi seçilmelidir.");
  const checkpoints = taskCheckpoints(input.araKontrolTarihleri === undefined ? storedCheckpoints(row) : input.araKontrolTarihleri, baslangic, bitis);
  if(string(row,"AliciID")!==aliciId){
    await pool.request().input("ID",id).query("DELETE FROM KysIletisimOkuma WHERE IcerikID=@ID");
  }
  await pool.request().input("ID",id).input("Baslik",baslik.slice(0,220)).input("Icerik",icerik).input("AliciID",aliciId).input("AliciAd",aliciAd||aliciId).input("Termin",termin).input("Baslangic",baslangic).input("Bitis",bitis).input("Kategori",kategori).input("Kontroller",JSON.stringify(checkpoints))
    .query("UPDATE KysIletisim SET Durum=CASE WHEN AliciID<>@AliciID THEN 'Başladı' WHEN Durum='Devam Ediyor' AND @Baslangic=@Bitis THEN 'Başladı' ELSE Durum END,Baslik=@Baslik,Icerik=@Icerik,AliciID=@AliciID,AliciAd=@AliciAd,TerminTarihi=@Termin,BaslangicTarihi=@Baslangic,BitisTarihi=@Bitis,Kategori=@Kategori,AraKontrolTarihleri=@Kontroller,UpdatedAt=GETDATE() WHERE ID=@ID");
  await pool.request().input("ID",id).input("UserID",user.userId).input("UserName",user.userName).query("INSERT INTO KysIletisimGorevLog (GorevID,Durum,KullaniciID,KullaniciAd) VALUES (@ID,'Düzenlendi',@UserID,@UserName)");
}

export async function deleteKysGorev(id:number,user:User){
  await ensureKysIletisimSchema();const pool=await cosmoPool;
  const row=(await pool.request().input("ID",id).query("SELECT TOP 1 OlusturanID,Durum FROM KysIletisim WHERE ID=@ID AND Tur='Görev'")).recordset[0];
  if(!row)throw new Error("Görev bulunamadı.");
  if(string(row,"OlusturanID")!==user.userId)throw new Error("Görevi yalnızca atayan kişi silebilir.");
  if(string(row,"Durum")==="Tamamlandı")throw new Error("Tamamlanan görevler silinemez.");
  await pool.request().input("ID",id).query("DELETE FROM KysIletisimOkuma WHERE IcerikID=@ID");
  await pool.request().input("ID",id).query("DELETE FROM KysIletisimGorevLog WHERE GorevID=@ID");
  await pool.request().input("ID",id).query("DELETE FROM KysIletisimOkuma WHERE IcerikID IN (SELECT ID FROM KysIletisim WHERE KonusmaID=@ID AND Tur IN ('Görev Yorumu','Termin Hatırlatma'))");
  await pool.request().input("ID",id).query("DELETE FROM KysIletisim WHERE KonusmaID=@ID AND Tur IN ('Görev Yorumu','Termin Hatırlatma')");
  await pool.request().input("ID",id).query("DELETE FROM KysIletisim WHERE ID=@ID AND Tur='Görev'");
}

// Reminders are materialized by the existing notification poll. Unique keys make repeated polls safe.
export async function getKysBildirimler(user:User){
  await ensureKysIletisimSchema();
  const pool=await cosmoPool;
  const today=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"});
  const tomorrow=new Date(new Date(`${today}T12:00:00+03:00`).getTime()+86400000).toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"});
  const tasks=(await pool.request().input("UserID",user.userId).query("SELECT * FROM KysIletisim WHERE Tur='Görev' AND AliciID=@UserID AND Durum<>'Tamamlandı'")).recordset;
  // Older installations may lack the unique reminder index. Read existing keys
  // once so polling does not create another reminder for every overdue task.
  const existingKeys = new Set((await pool.request().input("UserID",user.userId).query(
    "SELECT DISTINCT BildirimAnahtari FROM KysIletisim WHERE AliciID=@UserID AND Tur='Termin Hatırlatma' AND BildirimAnahtari IS NOT NULL"
  )).recordset.map(row=>string(row,"BildirimAnahtari")));
  for(const task of tasks){
    for (const checkpoint of storedCheckpoints(task).filter(day => day <= today)) {
      const key = `ara:${number(task,"ID")}:${user.userId}:${checkpoint}`;
      if (existingKeys.has(key)) continue;
      const insert = "INSERT INTO KysIletisim (Tur,Baslik,Icerik,OlusturanID,OlusturanAd,AliciID,KonusmaID,Durum,TerminTarihi,BildirimAnahtari) VALUES ('Termin Hatırlatma',@Baslik,@Icerik,@OlusturanID,@OlusturanAd,@UserID,@ID,'Aktif',@Termin,@Key)";
      await pool.request().input("ID",number(task,"ID")).input("UserID",user.userId).input("OlusturanID",string(task,"OlusturanID")).input("OlusturanAd",string(task,"OlusturanAd")).input("Baslik",`Ara kontrol: ${string(task,"Baslik")}`.slice(0,220)).input("Icerik",`Ara kontrol tarihi: ${checkpoint}`).input("Termin",checkpoint).input("Key",key)
        .query(hasMysqlConfig()?insert.replace("INSERT INTO","INSERT IGNORE INTO"):`IF NOT EXISTS (SELECT 1 FROM KysIletisim WHERE BildirimAnahtari=@Key) ${insert}`);
    }
    const end=date(task.BitisTarihi||task.TerminTarihi)?.slice(0,10);
    if(!end||end>tomorrow||(/^(gunluk|haftalik|aylik):/.test(string(task,"BildirimAnahtari"))&&end>today))continue;
    const stage=end<today?"Gecikti":end===today?"Bugün":"Yarın";
    const key=`termin:${number(task,"ID")}:${user.userId}:${end}:${stage}`;
    if(existingKeys.has(key))continue;
    const insert="INSERT INTO KysIletisim (Tur,Baslik,Icerik,OlusturanID,OlusturanAd,AliciID,KonusmaID,Durum,TerminTarihi,BildirimAnahtari) VALUES ('Termin Hatırlatma',@Baslik,@Icerik,@OlusturanID,@OlusturanAd,@UserID,@ID,'Aktif',@Termin,@Key)";
    await pool.request().input("ID",number(task,"ID")).input("UserID",user.userId).input("OlusturanID",string(task,"OlusturanID")).input("OlusturanAd",string(task,"OlusturanAd")).input("Baslik",`${stage}: ${string(task,"Baslik")}`.slice(0,220)).input("Icerik",`Görevin termin tarihi: ${end}`).input("Termin",end).input("Key",key)
      .query(hasMysqlConfig()?insert.replace("INSERT INTO","INSERT IGNORE INTO"):`IF NOT EXISTS (SELECT 1 FROM KysIletisim WHERE BildirimAnahtari=@Key) ${insert}`);
  }
  const data=await listKysIletisim(user, false);
  const events=(await pool.request().input("UserID",user.userId).query(`SELECT i.* FROM KysIletisim i
    INNER JOIN KysIletisim t ON t.ID=i.KonusmaID AND t.Tur='Görev'
    LEFT JOIN KysIletisimOkuma o ON o.IcerikID=i.ID AND o.KullaniciID=@UserID
    WHERE i.AliciID=@UserID AND o.ID IS NULL AND i.Tur IN ('Termin Hatırlatma','Görev Yorumu')
      AND (t.AliciID=@UserID OR t.OlusturanID=@UserID)
      AND (i.Tur='Görev Yorumu' OR (t.Durum<>'Tamamlandı' AND t.AliciID=@UserID AND (COALESCE(t.BitisTarihi,t.TerminTarihi)=i.TerminTarihi OR i.BildirimAnahtari LIKE 'ara:%')))
      AND (i.Tur='Görev Yorumu' OR i.ID IN (
        SELECT MAX(reminder.ID) FROM KysIletisim reminder
        WHERE reminder.AliciID=@UserID AND reminder.Tur='Termin Hatırlatma'
        GROUP BY reminder.BildirimAnahtari, reminder.KonusmaID, reminder.TerminTarihi
      ))`)).recordset.map(row=>({...mapItem(row),etiket:string(row,"Tur"),gorevId:number(row,"KonusmaID"),araKontrol:string(row,"BildirimAnahtari").startsWith("ara:")}));
  const items=[...events.filter(event=>{
    if(event.etiket!=="Termin Hatırlatma")return true;
    const due=String(event.terminTarihi).slice(0,10);
    if (event.araKontrol) return due <= today && data.gorevler.some(task => task.id === event.gorevId && task.araKontrolTarihleri.includes(due));
    return event.baslik.startsWith(due<today?"Gecikti:":due===today?"Bugün:":"Yarın:");
  }),...data.duyurular.filter((x:any)=>!x.okundu&&x.olusturanId!==user.userId).map((x:any)=>({...x,etiket:"Duyuru"})),...pendingMessageNotifications(data.mesajlar,user.userId),...data.gorevler.filter((x:any)=>!x.okundu&&x.aliciId===user.userId&&(!x.gunluk||String(x.baslangicTarihi).slice(0,10)<=today)).map((x:any)=>({...x,etiket:"Görev"}))].sort((a:any,b:any)=>String(b.createdAt).localeCompare(String(a.createdAt)));
  return {count:items.length,items:items.slice(0,8)};
}
