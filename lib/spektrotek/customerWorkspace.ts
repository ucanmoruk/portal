import { serviceInput } from './serviceReport';
import { readCustomerBalances } from './customerBalance';
import { resolveCustomerId } from './customerAliases';
import poolPromise, { cosmoPool } from '@/lib/db';
import { isNeonMigrated } from '@/lib/neonMigrationState';
import { hasMysqlConfig } from '@/lib/mysqlCompat';
import { findCompany } from './customerIdentity';
import type { SktCustomer } from './types';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let ready: Promise<void> | undefined;
export function ensureCustomerWorkspace() {
  return ready ??= (async () => {
    const pool = await cosmoPool;
    await pool.request().query(hasMysqlConfig() ? `CREATE TABLE IF NOT EXISTS SktCrmLink (
      SourceKey VARCHAR(100) PRIMARY KEY, CustomerID INT NOT NULL, KEY IX_CustomerID (CustomerID)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci` : `IF OBJECT_ID('SktCrmLink','U') IS NULL CREATE TABLE SktCrmLink (SourceKey NVARCHAR(100) PRIMARY KEY, CustomerID INT NOT NULL)`);
    await pool.request().query(hasMysqlConfig() ? `CREATE TABLE IF NOT EXISTS SktCrmService (
      ID INT AUTO_INCREMENT PRIMARY KEY, CustomerID INT NOT NULL, RequestKey VARCHAR(80) NOT NULL UNIQUE,
      ReportDate DATE NOT NULL, Device VARCHAR(300) NOT NULL, SerialNo VARCHAR(150), WorkDone TEXT NOT NULL,
      Parts TEXT, Technician VARCHAR(200), CreatedBy VARCHAR(80), CreatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      KEY IX_CustomerID (CustomerID)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci` : `IF OBJECT_ID('SktCrmService','U') IS NULL CREATE TABLE SktCrmService (
      ID INT IDENTITY PRIMARY KEY, CustomerID INT NOT NULL, RequestKey NVARCHAR(80) NOT NULL UNIQUE,
      ReportDate DATE NOT NULL, Device NVARCHAR(300) NOT NULL, SerialNo NVARCHAR(150), WorkDone NVARCHAR(MAX) NOT NULL,
      Parts NVARCHAR(MAX), Technician NVARCHAR(200), CreatedBy NVARCHAR(80), CreatedAt DATETIME DEFAULT GETDATE())`);
    if (hasMysqlConfig()) {
      const columns = await pool.request().query('SHOW COLUMNS FROM SktCrmService');
      if (!columns.recordset.some((c: Row) => c.Field === 'DetailsJson')) {
        try { await pool.request().query('ALTER TABLE SktCrmService ADD COLUMN IF NOT EXISTS DetailsJson TEXT NULL'); }
        catch (error) { if (!(await pool.request().query('SHOW COLUMNS FROM SktCrmService')).recordset.some((c: Row) => c.Field === 'DetailsJson')) throw error; }
      }
    } else await pool.request().query("IF COL_LENGTH('SktCrmService','DetailsJson') IS NULL ALTER TABLE SktCrmService ADD DetailsJson NVARCHAR(MAX) NULL");
  })().catch(error => { ready = undefined; throw error; });
}
export function customerFromRow(r: Row): SktCustomer {
  return { id: String(r.ID), name: r.Ad || '', type: r.Tur2 || 'Müşteri', address: r.Adres || '', phone: r.Telefon || '',
    email: r.Email || '', authorizedPerson: r.Yetkili || '', web: r.Web || '', taxNumber: r.VergiNo || '',
    taxOffice: r.VergiDairesi || '', notes: r.Notlar || '', status: r.Durum === 'Pasif' ? 'Passive' : 'Active' };
}
export async function readCustomer(id: number) {
  const pool = await poolPromise;
  const r = await pool.request().input('ID', id).query("SELECT * FROM RootTedarikci WHERE ID=@ID AND Kimin IN ('Spektrotek','Semih')");
  return r.recordset[0] ? customerFromRow(r.recordset[0]) : null;
}

/** Copies only firms actually referenced by Spektrotek requests/orders. Original general firms stay untouched. */
export async function syncRequestCustomers() {
  await ensureCustomerWorkspace();
  const root = await poolPromise, crm = await cosmoPool;
  const sources: Row[] = (await root.request().query(`SELECT DISTINCT c.* FROM RootTedarikci c JOIN STalepListe t ON t.FirmaID=c.ID`)).recordset;
  const orders: Row[] = (await crm.request().query("SELECT ID,FirmaAdi FROM KysTalep WHERE Seri='Spektrotek' AND Durum<>'Silindi' AND FirmaAdi IS NOT NULL")).recordset;
  const candidates = [...sources.map(r => ({ key: `legacy:${r.ID}`, row: r })), ...orders.map(r => ({ key: `kys:${r.ID}`, row: { Ad: r.FirmaAdi } as Row }))];
  const linkedSources = new Set((await crm.request().query('SELECT SourceKey FROM SktCrmLink')).recordset.map((r: Row) => String(r.SourceKey)));
  let added = 0, linked = 0;
  const conflicts: string[] = [];
  for (const { key, row } of candidates) {
    if (!String(row.Ad || '').trim()) continue;
    if (linkedSources.has(key)) continue;
    const tx = await root.transaction(); await tx.begin();
    let id: number;
    try {
      const rows: Row[] = (await tx.request().query(await isNeonMigrated() ? "SELECT * FROM RootTedarikci WHERE Kimin IN ('Spektrotek','Semih') FOR UPDATE" : "SELECT * FROM RootTedarikci WITH (UPDLOCK,HOLDLOCK) WHERE Kimin IN ('Spektrotek','Semih')")).recordset;
      let existing = rows.some(r => Number(r.ID) === Number(row.ID))
        ? customerFromRow(rows.find(r => Number(r.ID) === Number(row.ID))!)
        : findCompany(rows.map(customerFromRow), row.Ad, row.VergiNo || '');
      // An exact name may match only if tax identities do not contradict one another.
      if (!existing && row.VergiNo) {
        const byName = findCompany(rows.map(customerFromRow), row.Ad);
        if (byName && !byName.taxNumber) existing = byName;
        else if (byName) throw new Error('Firma adı ile vergi numarası çelişiyor.');
      }
      if (existing) id = Number(existing.id);
      else {
        const result = await tx.request().input('Ad', row.Ad).input('Tur2', row.Tur2 || 'Müşteri')
          .input('Yetkili', row.Yetkili || '').input('Telefon', row.Telefon || '').input('Email', row.Email || '')
          .input('Web', row.Web || '').input('Adres', row.Adres || '').input('VD', row.VergiDairesi || '')
          .input('VN', row.VergiNo || '').input('Notlar', row.Notlar || '')
          .query(`INSERT INTO RootTedarikci (Ad,Tur2,Yetkili,Telefon,Email,Web,Adres,VergiDairesi,VergiNo,Notlar,Kimin,Durum)
            OUTPUT INSERTED.ID VALUES (@Ad,@Tur2,@Yetkili,@Telefon,@Email,@Web,@Adres,@VD,@VN,@Notlar,'Spektrotek','Aktif')`);
        id = Number(result.recordset[0].ID); added++;
      }
      await tx.commit();
    } catch { await tx.rollback(); conflicts.push(key); continue; }
    // Unique source key makes a second import harmless. A committed firm is found by identity after a crash.
    await crm.request().input('Key', key).input('Customer', id).query(hasMysqlConfig()
      ? 'INSERT INTO SktCrmLink (SourceKey,CustomerID) VALUES (@Key,@Customer) ON DUPLICATE KEY UPDATE SourceKey=SourceKey'
      : 'IF NOT EXISTS(SELECT 1 FROM SktCrmLink WHERE SourceKey=@Key) INSERT INTO SktCrmLink (SourceKey,CustomerID) VALUES (@Key,@Customer)');
    linkedSources.add(key); linked++;
  }
  return { added, linked, conflicts };
}

export async function readCustomerWorkspace(id: number) {
  await ensureCustomerWorkspace();
  id = await resolveCustomerId(id);
  const customer = await readCustomer(id);
  if (!customer) throw new Error('Spektrotek müşterisi bulunamadı.');
  const root = await poolPromise, crm = await cosmoPool;
  const links: Row[] = (await crm.request().input('ID', id).query('SELECT SourceKey FROM SktCrmLink WHERE CustomerID=@ID')).recordset;
  const ids = [...new Set([id, ...links.filter(r => r.SourceKey.startsWith('legacy:')).map(r => Number(r.SourceKey.split(':')[1]))])];
  if (ids.some(n => !Number.isSafeInteger(n) || n <= 0)) throw new Error('Geçersiz firma bağlantısı.');
  const orderIds = links.filter(r => r.SourceKey.startsWith('kys:')).map(r => Number(r.SourceKey.split(':')[1])).filter(n => Number.isSafeInteger(n) && n > 0);
  const inIds = ids.join(',');
  const [requests, quotes, orders, services, balances] = await Promise.all([
    root.request().query(`SELECT TalepNo,ID,Kaynak,Detay,Tarih,Durum FROM STalepListe WHERE FirmaID IN (${inIds}) ORDER BY Tarih DESC,ID DESC`),
    root.request().query(`SELECT ID,TeklifNo,Tarih,GenelDurum,Toplam,ParaBirimi FROM STeklifListe WHERE FirmaID IN (${inIds}) AND Durum='Aktif' ORDER BY Tarih DESC,ID DESC`),
    crm.request().query(`SELECT t.ID,t.TalepNo,t.FirmaAdi,t.Durum,t.OlusturmaTarihi,
      COALESCE(f.Fatura_No,t.SiparisFaturaNo) AS FaturaNo, COALESCE(f.Toplam,t.SiparisFaturaTutari) AS FaturaTutari,
      COALESCE(f.VadeTarihi,t.SiparisVade) AS Vade,t.SiparisFaturaID,
      COALESCE((SELECT TOP 1 o.Odeme_Durumu FROM Odeme o WHERE o.Fatura_ID=f.ID AND ISNULL(o.Odeme_Durumu,'')<>'Proforma' ORDER BY o.ID DESC),(SELECT TOP 1 o.Odeme_Durumu FROM Odeme o WHERE o.Evrak_No=f.ProformaNo AND o.Fatura_ID IS NULL AND ISNULL(o.Odeme_Durumu,'')<>'Proforma' ORDER BY o.ID DESC),t.OdemeDurumu,'Ödeme Bekliyor') AS OdemeDurumu
      FROM KysTalep t LEFT JOIN Fatura f ON f.ID=t.SiparisFaturaID AND f.Durum='Aktif'
      WHERE t.Seri='Spektrotek' AND t.TalepTuru='Sipariş' AND t.Durum<>'Silindi' AND ${orderIds.length ? `t.ID IN (${orderIds.join(',')})` : '1=0'} ORDER BY t.ID DESC`),
    crm.request().input('ID', id).query('SELECT * FROM SktCrmService WHERE CustomerID=@ID ORDER BY ReportDate DESC,ID DESC'),
    readCustomerBalances(),
  ]);
  const ownOrders: Row[] = orders.recordset;
  const completed = ownOrders.filter(r => r.Durum === 'Tamamlandı').map(r => Number(r.ID));
  const purchases: Row[] = completed.length ? (await crm.request().query(`SELECT k.ID,k.MalzemeAdi,k.Kod,k.Marka,k.Miktar,k.Birim,t.TalepNo,t.OlusturmaTarihi FROM KysTalepKalem k JOIN KysTalep t ON t.ID=k.TalepID WHERE t.Seri='Spektrotek' AND t.Durum='Tamamlandı' AND t.ID IN (${completed.join(',')}) ORDER BY t.ID DESC,k.ID`)).recordset : [];
  return { customer: {...customer, openBalance:balances.get(id) ?? (balances.has(id) ? null : 0)}, requests: requests.recordset as Row[], quotes: quotes.recordset as Row[], orders: ownOrders,
    invoices: ownOrders.filter(r => r.FaturaNo), services: services.recordset as Row[], purchases };
}
export async function saveService(id: number, body: Row, userId: string) {
  await ensureCustomerWorkspace();
  id = await resolveCustomerId(id);
  if (!(await readCustomer(id))) throw new Error('Müşteri bulunamadı.');
  const parsed = serviceInput.safeParse(body);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || 'Servis bilgilerini kontrol edin.');
  const input = parsed.data;
  const pool = await cosmoPool;
  const { serviceType, status, issue, recommendations, contact, location, nextServiceDate } = input;
  const request = pool.request().input('Customer', id).input('Date', input.date).input('Device', input.device)
    .input('Serial', input.serial).input('Work', input.workDone).input('Parts', input.parts).input('Tech', input.technician)
    .input('Details', JSON.stringify({serviceType,status,issue,recommendations,contact,location,nextServiceDate}));
  if (body.serviceId !== undefined) {
    const serviceId = body.serviceId;
    if (!Number.isSafeInteger(serviceId) || serviceId <= 0) throw new Error('Geçersiz servis raporu.');
    const updated = await request.input('ServiceID', serviceId).query(
      `UPDATE SktCrmService SET ReportDate=@Date, Device=@Device, SerialNo=@Serial,
       WorkDone=@Work, Parts=@Parts, Technician=@Tech, DetailsJson=@Details
       WHERE ID=@ServiceID AND CustomerID=@Customer`);
    if (!updated.rowsAffected[0]) throw new Error('Servis raporu bulunamadı.');
    return serviceId;
  }
  const find = async () => (await pool.request().input('Key', input.requestKey).query('SELECT ID,CustomerID FROM SktCrmService WHERE RequestKey=@Key')).recordset[0];
  const previous = await find();
  if (previous) {
    if (Number(previous.CustomerID) !== id) throw new Error('Kayıt uyuşmazlığı.');
    return Number(previous.ID);
  }
  try {
    await request.input('Key', input.requestKey).input('User', userId)
      .query('INSERT INTO SktCrmService (CustomerID,RequestKey,ReportDate,Device,SerialNo,WorkDone,Parts,Technician,CreatedBy,DetailsJson) VALUES (@Customer,@Key,@Date,@Device,@Serial,@Work,@Parts,@Tech,@User,@Details)');
  } catch (error) {
    // A retry or simultaneous submit must return the already committed report.
    const existing = await find();
    if (!existing || Number(existing.CustomerID) !== id) throw error;
  }
  const saved = await find();
  if (!saved) throw new Error('Servis kaydı doğrulanamadı. Aynı formdan tekrar deneyin.');
  return Number(saved.ID);
}
