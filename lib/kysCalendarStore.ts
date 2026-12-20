import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { cosmoPool } from "@/lib/db";
import { hasMysqlConfig } from "@/lib/mysqlCompat";
import { ensureKysIletisimSchema, listKysIletisim, updateKysGorev, updateKysGorevDetails } from "@/lib/kysIletisimStore";
import { CalendarEvent, CalendarTask, eventTaskDates, hashTask, taskEvent } from "@/lib/kysCalendarMapping";
import { PortalUser } from "@/lib/portalYetki";
import { getPermissionPool } from "@/lib/permissionStore";

type User = Pick<PortalUser,"userId"|"userName">;
type Link = {taskId:number;eventId:string;hash:string;etag?:string;deleted?:boolean};
type Connection = {calendarId:string;refresh:string;links:Link[];lastSync?:string;error?:string};
let ready:Promise<void>|undefined;
export const calendarAccess=(user:PortalUser|null):user is PortalUser=>Boolean(user&&(user.isAdmin||user.can("laboratuvar.kys")||user.can("laboratuvar.kys.iletisim")||user.keys.some(key=>key.startsWith("laboratuvar.kys."))));
export function calendarConfig(){
  const clientId=process.env.GOOGLE_CALENDAR_CLIENT_ID,clientSecret=process.env.GOOGLE_CALENDAR_CLIENT_SECRET,base=process.env.NEXTAUTH_URL,secret=process.env.GOOGLE_CALENDAR_ENCRYPTION_KEY;
  if(!clientId||!clientSecret||!base||!secret||secret.length<32)throw new Error("Google Takvim kurulumu eksik. Yöneticiniz Google OAuth ve şifreleme ayarlarını tamamlamalı.");
  return {clientId,clientSecret,secret,redirectUri:new URL("/api/kys/iletisim/takvim/callback",base).href};
}
function encrypt(value:string){const key=createHash("sha256").update(calendarConfig().secret).digest(),iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,iv);return [iv.toString("base64"),Buffer.concat([cipher.update(value,"utf8"),cipher.final()]).toString("base64"),cipher.getAuthTag().toString("base64")].join(".");}
function decrypt(value:string){const [iv,data,tag]=value.split(".").map(v=>Buffer.from(v,"base64"));const cipher=createDecipheriv("aes-256-gcm",createHash("sha256").update(calendarConfig().secret).digest(),iv);cipher.setAuthTag(tag);return Buffer.concat([cipher.update(data),cipher.final()]).toString("utf8");}
async function schema(){
  if(!ready)ready=(async()=>{await ensureKysIletisimSchema();const pool=await cosmoPool;await pool.request().query(hasMysqlConfig()?`CREATE TABLE IF NOT EXISTS KysCalendarConnection (UserID VARCHAR(80) PRIMARY KEY, UserName VARCHAR(160) NOT NULL, Payload LONGTEXT NOT NULL, LockID VARCHAR(80) NULL, LockUntil BIGINT NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`:`IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME='KysCalendarConnection') CREATE TABLE KysCalendarConnection (UserID NVARCHAR(80) PRIMARY KEY,UserName NVARCHAR(160) NOT NULL,Payload NVARCHAR(MAX) NOT NULL,LockID NVARCHAR(80) NULL,LockUntil BIGINT NOT NULL DEFAULT 0)`);})().catch(e=>{ready=undefined;throw e;});
  await ready;
}
async function read(userId:string):Promise<Connection|null>{await schema();const pool=await cosmoPool;const row=(await pool.request().input("UserID",userId).query("SELECT Payload FROM KysCalendarConnection WHERE UserID=@UserID")).recordset[0];return row?JSON.parse(row.Payload):null;}
async function save(user:User,connection:Connection,lock:string){const pool=await cosmoPool;const result=await pool.request().input("UserID",user.userId).input("Payload",JSON.stringify(connection)).input("LockID",lock).input("Until",Date.now()+180000).query("UPDATE KysCalendarConnection SET Payload=@Payload,LockUntil=@Until WHERE UserID=@UserID AND LockID=@LockID");if(!result.rowsAffected[0])throw new Error("Takvim eşitleme kilidi değişti; tekrar deneyin.");}
export async function calendarStatus(user:User){let configured=true;try{calendarConfig();}catch{configured=false;}const c=await read(user.userId);return {configured,connected:Boolean(c),lastSync:c?.lastSync||null,error:c?.error||null};}
class GoogleError extends Error{constructor(public status:number){super(`Google Takvim isteği tamamlanamadı (${status}).`);}}
async function tokenRequest(params:Record<string,string>){const config=calendarConfig();const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,...params}),signal:AbortSignal.timeout(20000),cache:"no-store"});if(!response.ok)throw new Error("Google Takvim yetkisi alınamadı. Hesabı yeniden bağlayın.");return response.json() as Promise<{access_token:string;refresh_token?:string}>;}
async function google<T>(token:string,path:string,method="GET",body?:unknown,etag?:string):Promise<T>{const response=await fetch(`https://www.googleapis.com/calendar/v3/${path}`,{method,headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json",...(etag?{"If-Match":etag}:{})},body:body?JSON.stringify(body):undefined,cache:"no-store",signal:AbortSignal.timeout(20000)});if(!response.ok)throw new GoogleError(response.status);return (response.status===204?{}:await response.json()) as T;}
export async function connectCalendar(user:User,code:string,verifier:string){
  await schema();const tokens=await tokenRequest({code,code_verifier:verifier,redirect_uri:calendarConfig().redirectUri,grant_type:"authorization_code"});
  if(!tokens.refresh_token)throw new Error("Google çevrimdışı erişim izni vermedi. Yeniden bağlayın.");
  const existing=await read(user.userId);let calendarId=existing?.calendarId;
  if(calendarId){try{await google(tokens.access_token,`calendars/${encodeURIComponent(calendarId)}`);}catch(e){if(e instanceof GoogleError&&e.status===404)calendarId=undefined;else throw e;}}
  if(!calendarId)calendarId=(await google<{id:string}>(tokens.access_token,"calendars","POST",{summary:"Portal Görevler",timeZone:"Europe/Istanbul"})).id;
  const connection:Connection={calendarId,refresh:encrypt(tokens.refresh_token),links:existing?.calendarId===calendarId?existing.links:[]};
  const pool=await cosmoPool;const tx=await pool.transaction();await tx.begin();try{
    await tx.request().input("UserID",user.userId).input("Now",Date.now()).query("DELETE FROM KysCalendarConnection WHERE UserID=@UserID AND LockUntil<@Now");
    await tx.request().input("UserID",user.userId).input("UserName",user.userName).input("Payload",JSON.stringify(connection)).query("INSERT INTO KysCalendarConnection (UserID,UserName,Payload) VALUES (@UserID,@UserName,@Payload)");await tx.commit();
  }catch(e){await tx.rollback();throw e;}
}
export async function disconnectCalendar(user:User){await schema();const pool=await cosmoPool;const c=await read(user.userId);const result=await pool.request().input("UserID",user.userId).input("Now",Date.now()).query("DELETE FROM KysCalendarConnection WHERE UserID=@UserID AND LockUntil<@Now");if(c&&!result.rowsAffected[0])throw new Error("Eşitleme sürüyor. Biraz sonra tekrar deneyin.");}
async function importEvent(user:User,event:CalendarEvent,calendarId:string){
  const dates=eventTaskDates(event),key=`google:${createHash("sha256").update(`${user.userId}:${calendarId}:${event.id}`).digest("hex")}`;
  const pool=await cosmoPool;const existing=(await pool.request().input("Key",key).query("SELECT ID FROM KysIletisim WHERE BildirimAnahtari=@Key")).recordset[0];if(existing)return Number(existing.ID);
  const tx=await pool.transaction();await tx.begin();try{
    const result=await tx.request().input("Key",key).input("Title",(event.summary||"Takvim görevi").slice(0,220)).input("Description",event.description||"Google / iPhone takviminden oluşturuldu.").input("UserID",user.userId).input("UserName",user.userName).input("Start",dates.start).input("End",dates.end)
      .query("INSERT INTO KysIletisim (Tur,Baslik,Icerik,OlusturanID,OlusturanAd,AliciID,AliciAd,Durum,BaslangicTarihi,BitisTarihi,TerminTarihi,Kategori,BildirimAnahtari) OUTPUT INSERTED.ID VALUES ('Görev',@Title,@Description,@UserID,@UserName,@UserID,@UserName,'Başladı',@Start,@End,@End,'Rutin',@Key)");
    const id=Number(result.recordset[0]?.ID);await tx.request().input("ID",id).input("UserID",user.userId).input("UserName",user.userName).query("INSERT INTO KysIletisimGorevLog (GorevID,Durum,KullaniciID,KullaniciAd) VALUES (@ID,'Başladı',@UserID,@UserName)");await tx.commit();return id;
  }catch(e){await tx.rollback();throw e;}
}
export async function syncCalendar(user:User){
  await schema();const pool=await cosmoPool,lock=randomUUID();const acquired=await pool.request().input("UserID",user.userId).input("Now",Date.now()).input("Until",Date.now()+180000).input("LockID",lock).query("UPDATE KysCalendarConnection SET LockID=@LockID,LockUntil=@Until WHERE UserID=@UserID AND LockUntil<@Now");
  if(!acquired.rowsAffected[0])return;
  const c=await read(user.userId);if(!c)return;
  try{
    const {access_token:token}=await tokenRequest({grant_type:"refresh_token",refresh_token:decrypt(c.refresh)});
    const path=`calendars/${encodeURIComponent(c.calendarId)}/events`,events=new Map<string,CalendarEvent>();
    // A rolling window expands recurring events into separate tasks. Existing links outside it are fetched individually.
    const now=new Date(),min=new Date(now),max=new Date(now);min.setFullYear(min.getFullYear()-1);max.setFullYear(max.getFullYear()+2);
    let page:string|undefined;
    do{await save(user,c,lock);const query=new URLSearchParams({singleEvents:"true",showDeleted:"true",maxResults:"250",timeMin:min.toISOString(),timeMax:max.toISOString(),...(page?{pageToken:page}:{})});const result=await google<{items?:CalendarEvent[];nextPageToken?:string}>(token,`${path}?${query}`);for(const event of result.items||[])events.set(event.id,event);page=result.nextPageToken;if(events.size>5000)throw new Error("Takvimde 5000'den fazla etkinlik var; takvim kapsamını daraltın.");}while(page);
    const data=await listKysIletisim(user,false),tasks=new Map<number,CalendarTask>(data.gorevler.map(task=>[task.id,task]));
    for(const link of c.links){
      await save(user,c,lock);if(link.deleted)continue;
      let event=events.get(link.eventId);
      if(!event){try{event=await google<CalendarEvent>(token,`${path}/${encodeURIComponent(link.eventId)}`);}catch(e){if(e instanceof GoogleError&&[404,410].includes(e.status))event={id:link.eventId,status:"cancelled"};else throw e;}}
      const task=tasks.get(link.taskId);
      if(!task){await google(token,`${path}/${encodeURIComponent(link.eventId)}`,"DELETE").catch(e=>{if(!(e instanceof GoogleError&&[404,410].includes(e.status)))throw e;});link.deleted=true;continue;}
      if(event.status==="cancelled"){
        // Deleting the calendar entry completes the task; portal records and history stay intact.
        if(task.durum!=="Tamamlandı")await updateKysGorev(task.id,"Tamamlandı",user);
        link.deleted=true;continue;
      }
      const portalChanged=hashTask(task)!==link.hash,remoteChanged=event.etag!==link.etag;
      if(remoteChanged&&!portalChanged&&task.durum!=="Tamamlandı"&&task.olusturanId===user.userId){
        const dates=eventTaskDates(event);
        // Preserve recipient, category and valid checkpoints; calendar cannot reassign tasks or spoof status.
        const full=data.gorevler.find(t=>t.id===task.id)!;
        await updateKysGorevDetails(task.id,{baslik:event.summary||"Takvim görevi",icerik:event.description||"Google / iPhone takviminden oluşturuldu.",aliciId:task.aliciId,aliciAd:full.aliciAd,kategori:full.kategori||"Rutin",baslangicTarihi:dates.start,bitisTarihi:dates.end,araKontrolTarihleri:full.araKontrolTarihleri.filter((day:string)=>day>=dates.start&&day<=dates.end)},user);
        Object.assign(task,{baslik:(event.summary||"Takvim görevi").slice(0,220),icerik:event.description||"Google / iPhone takviminden oluşturuldu.",baslangicTarihi:dates.start,bitisTarihi:dates.end,terminTarihi:dates.end,durum:task.durum==="Devam Ediyor"&&dates.start===dates.end?"Başladı":task.durum});
      }
      if(portalChanged||remoteChanged){event=await google<CalendarEvent>(token,`${path}/${encodeURIComponent(link.eventId)}`,"PATCH",taskEvent(task,event),event.etag);}
      link.hash=hashTask(task);link.etag=event.etag;
    }
    for(const event of events.values()){
      if(event.status==="cancelled"||c.links.some(link=>link.eventId===event.id))continue;
      const exportedTask=[...tasks.values()].find(task=>createHash("sha256").update(`${user.userId}:${task.id}`).digest("hex")===event.id);
      if(exportedTask){c.links.push({taskId:exportedTask.id,eventId:event.id,hash:"",etag:event.etag});continue;}
      await save(user,c,lock);const id=await importEvent(user,event,c.calendarId);const task=(await listKysIletisim(user,false)).gorevler.find(t=>t.id===id);if(!task)throw new Error("Takvim görevi alınamadı.");tasks.set(id,task);c.links.push({taskId:id,eventId:event.id,hash:hashTask(task),etag:event.etag});await save(user,c,lock);
    }
    for(const task of tasks.values()){
      if(c.links.some(link=>link.taskId===task.id)||!task.baslangicTarihi&&!task.terminTarihi)continue;
      await save(user,c,lock);
      // Deterministic IDs avoid duplicate Google events after a process/network failure.
      const id=createHash("sha256").update(`${user.userId}:${task.id}`).digest("hex");let event:CalendarEvent;
      try{event=await google<CalendarEvent>(token,path,"POST",{...taskEvent(task),id});}catch(e){if(e instanceof GoogleError&&e.status===409)event=await google<CalendarEvent>(token,`${path}/${id}`);else throw e;}
      c.links.push({taskId:task.id,eventId:event.id,hash:hashTask(task),etag:event.etag});await save(user,c,lock);
    }
    c.lastSync=new Date().toISOString();c.error=undefined;await save(user,c,lock);
  }catch(e){c.error=e instanceof Error?e.message:"Takvim eşitlenemedi.";await save(user,c,lock);throw e;}
  finally{await pool.request().input("UserID",user.userId).input("LockID",lock).query("UPDATE KysCalendarConnection SET LockID=NULL,LockUntil=0 WHERE UserID=@UserID AND LockID=@LockID");}
}
export async function syncAllCalendars(){await schema();const pool=await cosmoPool;const rows=(await pool.request().query("SELECT UserID,UserName FROM KysCalendarConnection")).recordset;let failed=0;for(const row of rows){try{const keys=row.UserID==="2"?[]:(await (await getPermissionPool()).request().input("userId",parseInt(row.UserID,10)||0).query("SELECT MenuKey FROM PortalYetki WHERE KullaniciID=@userId")).recordset.map(r=>String(r.MenuKey));if(row.UserID!=="2"&&!keys.some(key=>key==="laboratuvar.kys"||key.startsWith("laboratuvar.kys.")))continue;await syncCalendar({userId:row.UserID,userName:row.UserName});}catch{failed++;}}return {total:rows.length,failed};}
