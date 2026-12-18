/** Explicit one-off SRM → portal import. Read-only source; tenant-local identities; no credentials/payload logs.
 * Dry-run: node scripts/sync-srm-customers.cjs
 * Apply: node scripts/sync-srm-customers.cjs --apply
 */
require('./register-local-ts.cjs');
const mssql=require('mssql'),crypto=require('node:crypto'),fs=require('node:fs');
const {default:destination,cosmoPool}=require('../lib/db.ts');
const {companyKey,findCompany,taxKey}=require('../lib/spektrotek/customerIdentity.ts');
const {customerFromRow,ensureCustomerWorkspace,syncRequestCustomers}=require('../lib/spektrotek/customerWorkspace.ts');
const apply=process.argv.includes('--apply');
const firmFields=['Ad','Tur2','Yetkili','Telefon','Email','Web','Adres','VergiDairesi','VergiNo'];
const requestFields=['TalepNo','Tarih','Onem','Durum','OlusturanID','AtananID','Tur','GenelDurum','FirmaID','Mail','Kategori','Detay','TeklifID','FaturaNo','Odeme','Distributor','Kaynak'];
const fingerprint=row=>crypto.createHash('sha256').update(JSON.stringify(row)).digest('hex');
(async()=>{
 let source;
 try{
  source=await new mssql.ConnectionPool({server:process.env.DB_SERVER,user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.MSSQL_ROOT_DB||process.env.DB_NAME,
   connectionTimeout:5000,requestTimeout:30000,options:{encrypt:true,trustServerCertificate:true},pool:{max:1,min:0}}).connect();
  const firms=(await source.request().query(`SELECT ID,${firmFields.join(',')},Notlar,Durum,Kimin FROM RootTedarikci WHERE Kimin IN ('Spektrotek','Semih') OR ID IN (SELECT FirmaID FROM STalepListe)`)).recordset;
  const requests=(await source.request().query(`SELECT ID,${requestFields.join(',')} FROM STalepListe ORDER BY ID`)).recordset;
  const root=await destination,crm=await cosmoPool;
  const existingRequests=(await root.request().query('SELECT * FROM STalepListe')).recordset;
  for(const r of requests){const old=existingRequests.find(t=>Number(t.ID)===Number(r.ID));if(old&&String(old.TalepNo)!==String(r.TalepNo))throw Error('Request identity conflict; import stopped.');}
  const summary={apply,sourceCustomers:firms.length,sourceRequests:requests.length,sourceLatest:requests.reduce((max,r)=>r.Tarih&&new Date(r.Tarih)>new Date(max)?new Date(r.Tarih).toISOString():max,'1970-01-01T00:00:00.000Z'),newCustomers:0,updatedCustomers:0,newRequests:0,updatedRequests:0,unchanged:0};
  if(!apply){summary.newRequests=requests.filter(r=>!existingRequests.some(t=>Number(t.ID)===r.ID)).length;console.log(JSON.stringify(summary));return;}
  await ensureCustomerWorkspace();
  await crm.request().query(`CREATE TABLE IF NOT EXISTS SktSrmImport (SourceKey VARCHAR(100) PRIMARY KEY,TargetID INT NOT NULL,Fingerprint CHAR(64) NOT NULL,ImportedAt DATETIME DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci`);
  const prior=new Map((await crm.request().query('SELECT SourceKey,TargetID,Fingerprint FROM SktSrmImport')).recordset.map(r=>[r.SourceKey,r]));
  const record=async(key,id,hash)=>{await crm.request().input('Key',key).input('Target',id).input('Hash',hash).query(`INSERT INTO SktSrmImport (SourceKey,TargetID,Fingerprint) VALUES (@Key,@Target,@Hash) ON DUPLICATE KEY UPDATE TargetID=VALUES(TargetID),Fingerprint=VALUES(Fingerprint),ImportedAt=CURRENT_TIMESTAMP`)};
  const mapping=new Map();
  const currentCustomers=(await root.request().query("SELECT * FROM RootTedarikci WHERE Kimin IN ('Spektrotek','Semih')")).recordset;
  const legacyLinks=new Map((await crm.request().query('SELECT SourceKey,CustomerID FROM SktCrmLink')).recordset.map(r=>[r.SourceKey,Number(r.CustomerID)]));
  const same=(a,b,field)=>field==='Tarih'?String(a instanceof Date?a.toISOString():a||'').slice(0,10)===String(b instanceof Date?b.toISOString():b||'').slice(0,10):String(a??'').trim()===String(b??'').trim();
  for(const row of firms){
   const key=`customer:${row.ID}`,hash=fingerprint(row),old=prior.get(key);
   if(old?.Fingerprint===hash){mapping.set(row.ID,Number(old.TargetID));summary.unchanged++;continue;}
   const known=currentCustomers.find(c=>Number(c.ID)===Number(old?.TargetID||legacyLinks.get(`legacy:${row.ID}`))) || currentCustomers.find(c=>Number(c.ID)===Number(row.ID)&&companyKey(c.Ad||'')===companyKey(row.Ad||''));
   if(known&&firmFields.filter(f=>String(row[f]??'').trim()).every(f=>same(known[f],row[f],f))){mapping.set(row.ID,Number(known.ID));await record(key,Number(known.ID),hash);summary.unchanged++;continue;}
   const tx=await root.transaction();await tx.begin();let id;
   try{
    const current=(await tx.request().query("SELECT * FROM RootTedarikci WHERE Kimin IN ('Spektrotek','Semih') FOR UPDATE")).recordset;
    let matched=old&&current.find(c=>Number(c.ID)===Number(old.TargetID));
    if(!matched)matched=current.find(c=>Number(c.ID)===Number(row.ID)&&(companyKey(c.Ad||'')===companyKey(row.Ad||'')||(taxKey(row.VergiNo||'')&&taxKey(c.VergiNo||'')===taxKey(row.VergiNo||''))));
    if(!matched){const legacy=(await crm.request().input('Key',`legacy:${row.ID}`).query('SELECT CustomerID FROM SktCrmLink WHERE SourceKey=@Key')).recordset[0];if(legacy)matched=current.find(c=>Number(c.ID)===Number(legacy.CustomerID));}
    if(!matched){const match=findCompany(current.map(customerFromRow),row.Ad||'',row.VergiNo||'');if(match)matched=current.find(c=>String(c.ID)===match.id);}
    const req=tx.request();for(const field of firmFields)req.input(field,row[field]??'');
    if(matched){id=Number(matched.ID);const fields=firmFields.filter(f=>String(row[f]??'').trim());if(fields.length)await req.input('ID',id).query(`UPDATE RootTedarikci SET ${fields.map(f=>`${f}=@${f}`).join(',')} WHERE ID=@ID AND Kimin IN ('Spektrotek','Semih')`);summary.updatedCustomers++;}
    else {const result=await req.input('Notes',row.Notlar||'').query(`INSERT INTO RootTedarikci (${firmFields.join(',')},Notlar,Kimin,Durum) OUTPUT INSERTED.ID VALUES (${firmFields.map(f=>'@'+f).join(',')},@Notes,'Spektrotek','Aktif')`);id=Number(result.recordset[0].ID);summary.newCustomers++;}
    await tx.commit();
   }catch(e){await tx.rollback();throw e;}
   mapping.set(row.ID,id);currentCustomers.push({...row,ID:id,Kimin:'Spektrotek'});await record(key,id,hash);
  }
  for(const row of requests){
   const key=`request:${row.ID}`,hash=fingerprint(row),old=prior.get(key);
   if(old?.Fingerprint===hash){summary.unchanged++;continue;}
   const customer=mapping.get(row.FirmaID);if(!customer)throw Error('Source customer not mapped; stopped.');
   const known=existingRequests.find(r=>Number(r.ID)===Number(old?.TargetID||row.ID));
   if(known&&requestFields.every(f=>same(known[f],f==='FirmaID'?customer:row[f],f))){await record(key,Number(known.ID),hash);summary.unchanged++;continue;}
   const tx=await root.transaction();await tx.begin();let id;
   try{
    const candidates=(await tx.request().input('SourceID',old?Number(old.TargetID):row.ID).query('SELECT ID,TalepNo FROM STalepListe WHERE ID=@SourceID FOR UPDATE')).recordset;
    if(candidates.some(r=>String(r.TalepNo)!==String(row.TalepNo)))throw Error('Request number conflict; stopped.');
    const existing=candidates[0];if(old&&existing&&Number(existing.ID)!==Number(old.TargetID))throw Error('Request mapping conflict; stopped.');
    const req=tx.request();for(const field of requestFields)req.input(field,field==='FirmaID'?customer:row[field]??null);
    if(existing){id=Number(existing.ID);await req.input('ID',id).query(`UPDATE STalepListe SET ${requestFields.filter(f=>f!=='TalepNo').map(f=>`${f}=@${f}`).join(',')} WHERE ID=@ID`);summary.updatedRequests++;}
    else {const result=await req.input('SourceID',row.ID).query(`INSERT INTO STalepListe (ID,${requestFields.join(',')}) OUTPUT INSERTED.ID VALUES (@SourceID,${requestFields.map(f=>'@'+f).join(',')})`);id=Number(result.recordset[0].ID);summary.newRequests++;}
    await tx.commit();
   }catch(e){await tx.rollback();throw e;}
   await record(key,id,hash);
  }
  summary.links=await syncRequestCustomers();
  fs.mkdirSync('artifacts',{recursive:true});fs.writeFileSync('artifacts/srm-import-summary.json',JSON.stringify({...summary,completedAt:new Date().toISOString()},null,2));
  console.log(JSON.stringify(summary));
 }finally{if(source)await source.close();}
})().then(()=>process.exit()).catch(e=>{console.error('SRM import stopped:',e.code||e.message);process.exit(1)});
