import { createHash, randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { cosmoPool } from '@/lib/db';
import { hasMysqlConfig } from '@/lib/mysqlCompat';
import { getAllSettings } from '@/lib/settings';
import { serviceMailInput } from './serviceReport';
import { servicePdf, type readService } from './serviceStore';

let ready: Promise<void> | undefined;
async function ensureMail() {
  return ready ??= (async () => {
    const pool = await cosmoPool;
    await pool.request().query(hasMysqlConfig() ? `CREATE TABLE IF NOT EXISTS SktCrmServiceMail (
      ID INT AUTO_INCREMENT PRIMARY KEY, ServiceID INT NOT NULL, RequestKey VARCHAR(80) NOT NULL UNIQUE,
      PayloadHash VARCHAR(64) NOT NULL, Recipients TEXT NOT NULL, Subject VARCHAR(200) NOT NULL,
      Status VARCHAR(30) NOT NULL, MessageID VARCHAR(200), CreatedBy VARCHAR(80), CreatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      KEY IX_ServiceID(ServiceID)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci` : `IF OBJECT_ID('SktCrmServiceMail','U') IS NULL CREATE TABLE SktCrmServiceMail (
      ID INT IDENTITY PRIMARY KEY, ServiceID INT NOT NULL, RequestKey NVARCHAR(80) NOT NULL UNIQUE,
      PayloadHash VARCHAR(64) NOT NULL, Recipients NVARCHAR(MAX) NOT NULL, Subject NVARCHAR(200) NOT NULL,
      Status NVARCHAR(30) NOT NULL, MessageID NVARCHAR(200), CreatedBy NVARCHAR(80), CreatedAt DATETIME DEFAULT GETDATE())`);
  })().catch(e => { ready=undefined;throw e; });
}
export async function serviceMailHistory(id: number) {
  await ensureMail();
  return (await (await cosmoPool).request().input('ID',id).query('SELECT TOP 20 ID,Recipients,Subject,Status,CreatedAt FROM SktCrmServiceMail WHERE ServiceID=@ID ORDER BY ID DESC')).recordset;
}
export async function sendServiceMail(data: NonNullable<Awaited<ReturnType<typeof readService>>>, body: unknown, actor: string) {
  const parsed=serviceMailInput.safeParse(body);
  if(!parsed.success) throw new Error('Alıcı adreslerini, konu ve mesajı kontrol edin (en fazla 10 alıcı ve 10 bilgi alıcısı).');
  const input=parsed.data;
  const to=[...new Set(input.to.map(s=>s.toLowerCase()))], cc=[...new Set(input.cc.map(s=>s.toLowerCase()))].filter(s=>!to.includes(s));
  const hash=createHash('sha256').update(JSON.stringify({to,cc,subject:input.subject,message:input.message})).digest('hex');
  await ensureMail();
  const pool=await cosmoPool;
  const find=async()=>(await pool.request().input('Key',input.requestKey).query('SELECT ServiceID,PayloadHash,Status FROM SktCrmServiceMail WHERE RequestKey=@Key')).recordset[0];
  const previous=await find();
  const existing=(row: Record<string,unknown>)=>{
    if(Number(row.ServiceID)!==data.report.ID || row.PayloadHash!==hash)throw new Error('Gönderim anahtarı başka bir mesaj için kullanılmış.');
    return {status:String(row.Status)};
  };
  if(previous)return existing(previous);
  try {
    await pool.request().input('Service',data.report.ID).input('Key',input.requestKey).input('Hash',hash).input('Recipients',JSON.stringify({to,cc}))
      .input('Subject',input.subject).input('Actor',actor).query("INSERT INTO SktCrmServiceMail (ServiceID,RequestKey,PayloadHash,Recipients,Subject,Status,CreatedBy) VALUES (@Service,@Key,@Hash,@Recipients,@Subject,'Hazırlanıyor',@Actor)");
  } catch(error) {const row=await find();if(row)return existing(row);throw error;}
  const status=async(value:string,messageID='')=>pool.request().input('Key',input.requestKey).input('Status',value).input('MessageID',messageID).query('UPDATE SktCrmServiceMail SET Status=@Status,MessageID=@MessageID WHERE RequestKey=@Key');
  let smtpStarted=false;
  try {
    const cfg=await getAllSettings();
    const setting=(key:string,fallback='')=>cfg[`SPEKTROTEK_${key}`]||process.env[`SPEKTROTEK_${key}`]||cfg[key]||process.env[key]||fallback;
    const host=setting('MAIL_HOST').trim().replace(/^smtps?:\/\//i,''), user=setting('MAIL_USER').trim(),pass=setting('MAIL_PASS'),port=Number(setting('MAIL_PORT','587'));
    if(!host||/[\s/\\]/.test(host)||!user||!pass||!Number.isInteger(port)||port<1||port>65535)throw new Error('Mail sunucusu ayarları eksik. SPEKTROTEK_MAIL_* veya MAIL_* ayarlarını kontrol edin.');
    const from=setting('MAIL_FROM',user);
    if(/[\r\n]/.test(from))throw new Error('Gönderen adresi geçersiz.');
    const pdf=await servicePdf(data);
    const transport=nodemailer.createTransport({host,port,secure:setting('MAIL_SECURE',port===465?'true':'false')==='true',auth:{user,pass},connectionTimeout:15000,greetingTimeout:15000,socketTimeout:45000,disableFileAccess:true,disableUrlAccess:true});
    const messageId=`<spektrotek-service-${randomUUID()}@portal.local>`;
    await status('Gönderiliyor',messageId);
    smtpStarted=true;
    const info=await transport.sendMail({from,to,cc,subject:input.subject,messageId,text:input.message||`SR-${data.report.ID} numaralı servis raporu ekte bilgilerinize sunulmuştur.`,attachments:[{filename:`Spektrotek-Servis-SR-${data.report.ID}.pdf`,content:pdf,contentType:'application/pdf'}]});
    const accepted=(info.accepted||[]).map(v=>String(v).toLowerCase());
    if(info.rejected?.length || [...to,...cc].some(v=>!accepted.includes(v))) {await status('Belirsiz',messageId);return {status:'Belirsiz'};}
    await status('Gönderildi',messageId);
    return {status:'Gönderildi'};
  } catch(error) {
    await status(smtpStarted?'Belirsiz':'Hata').catch(()=>{});
    if(smtpStarted)return {status:'Belirsiz'};
    throw error;
  }
}
