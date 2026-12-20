/* eslint-disable @typescript-eslint/no-require-imports */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),originalResolve=Module._resolveFilename;
Module._resolveFilename=function(name,parent,...args){return originalResolve.call(this,name.startsWith('@/')?path.join(root,name.slice(2)):name,parent,...args);};
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const mapping=require('../lib/kysCalendarMapping.ts'),messages=require('../lib/kysMessageReply.ts');
const user={userId:'2',userName:'Test'},baseTask={id:10,baslik:'Test görev',icerik:'Açıklama',durum:'Başladı',baslangicTarihi:'2026-12-05',bitisTarihi:'2026-12-06',terminTarihi:'2026-12-06',olusturanId:'2',aliciId:'2',aliciAd:'Test',kategori:'Rutin',araKontrolTarihleri:[]};
assert.deepEqual(mapping.eventTaskDates({start:{date:'2026-12-05'},end:{date:'2026-12-07'}}),{start:'2026-12-05',end:'2026-12-06'});
assert.deepEqual(mapping.eventTaskDates({start:{dateTime:'2026-12-04T23:30:00Z'},end:{dateTime:'2026-12-05T21:00:00Z'}}),{start:'2026-12-05',end:'2026-12-05'});
assert.deepEqual(mapping.taskEvent(baseTask).end,{date:'2026-12-07'});
const timed={id:'timed',start:{dateTime:'2026-12-05T10:00:00+03:00'},end:{dateTime:'2026-12-06T18:00:00+03:00'}};
assert.deepEqual(mapping.taskEvent(baseTask,timed).start,timed.start);
assert.equal(messages.messageReplyStatus([{olusturanId:'3',durum:'Tamamlandı'}],'2'),'Tamamlandı');
assert.equal(messages.pendingMessageNotifications([{id:1,messages:[{id:1,olusturanId:'3',durum:'Tamamlandı'}]}],'2').length,0);
assert.equal(messages.messageReplyStatus([{olusturanId:'2',durum:'Aktif'},{olusturanId:'3'}],'2'),'Yanıtınız bekleniyor');

process.env.GOOGLE_CALENDAR_CLIENT_ID='test';process.env.GOOGLE_CALENDAR_CLIENT_SECRET='test';process.env.GOOGLE_CALENDAR_ENCRYPTION_KEY='test-encryption-secret-at-least-32-characters';process.env.NEXTAUTH_URL='https://portal.example';
function encrypted(){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',crypto.createHash('sha256').update(process.env.GOOGLE_CALENDAR_ENCRYPTION_KEY).digest(),iv),data=Buffer.concat([cipher.update('refresh-token'),cipher.final()]);return [iv,data,cipher.getAuthTag()].map(v=>v.toString('base64')).join('.');}
let messageAllowed=false,messageStatus="Aktif",messageReplies=0;
let connection,tasks,events,importKeys,updates,statusUpdates,requests,locked=false,etagFailure=false,failInsertAfterCreation=false,version=0;
function reset(){connection={calendarId:'test-cal',refresh:encrypted(),links:[]};tasks=[structuredClone(baseTask)];events=new Map();importKeys=new Map();updates=[];statusUpdates=[];requests=[];locked=false;etagFailure=false;failInsertAfterCreation=false;}
function query(sql,p){
  if(sql.startsWith('SELECT TOP 1 ID FROM KysIletisimKatilimci'))return {recordset:messageAllowed?[{ID:1}]:[],rowsAffected:[]};
  if(sql.startsWith("UPDATE KysIletisim SET Durum='Tamamlandı'")){messageStatus='Tamamlandı';return {recordset:[],rowsAffected:[1]};}
  if(sql.startsWith("UPDATE KysIletisim SET Durum='Aktif'")){messageStatus='Aktif';return {recordset:[],rowsAffected:[1]};}
  if(sql.startsWith("SELECT TOP 1 * FROM KysIletisim WHERE KonusmaID"))return {recordset:[{ID:77,Tur:'Mesaj',OlusturanID:'2',AliciID:'3',Baslik:'Test'}],rowsAffected:[]};
  if(sql.startsWith('INSERT INTO KysIletisim (Tur')&&sql.includes("VALUES ('Mesaj'")){messageReplies++;return {recordset:[],rowsAffected:[1]};}

  if(sql.startsWith('UPDATE KysCalendarConnection SET LockID=@LockID')){if(locked)return {recordset:[],rowsAffected:[0]};locked=p.LockID;return {recordset:[],rowsAffected:[1]};}
  if(sql.startsWith('UPDATE KysCalendarConnection SET LockID=NULL')){locked=false;return {recordset:[],rowsAffected:[1]};}
  if(sql.startsWith('UPDATE KysCalendarConnection SET Payload')){if(locked!==p.LockID)return {recordset:[],rowsAffected:[0]};connection=JSON.parse(p.Payload);return {recordset:[],rowsAffected:[1]};}
  if(sql.startsWith('SELECT Payload'))return {recordset:[{Payload:JSON.stringify(connection)}],rowsAffected:[]};
  if(sql.startsWith('SELECT ID FROM KysIletisim WHERE BildirimAnahtari'))return {recordset:importKeys.has(p.Key)?[{ID:importKeys.get(p.Key)}]:[],rowsAffected:[]};
  if(sql.startsWith('INSERT INTO KysIletisim (Tur')){const id=100+tasks.length;tasks.push({...structuredClone(baseTask),id,baslik:p.Title,icerik:p.Description,baslangicTarihi:p.Start,bitisTarihi:p.End,terminTarihi:p.End});importKeys.set(p.Key,id);return {recordset:[{ID:id}],rowsAffected:[1]};}
  return {recordset:[],rowsAffected:[1]};
}
function request(){const params={};return {input(k,v){params[k]=v;return this;},async query(sql){return query(sql,params);}};}
const pool={request,transaction:async()=>({request,begin:async()=>{},commit:async()=>{},rollback:async()=>{}})};
function mock(file,exports){const filename=path.join(root,file);require.cache[filename]={id:filename,filename,loaded:true,exports};}
mock('lib/db.ts',{cosmoPool:Promise.resolve(pool)});mock('lib/mysqlCompat.ts',{hasMysqlConfig:()=>false});
mock('lib/permissionStore.ts',{getPermissionPool:async()=>pool});
mock('lib/kysIletisimStore.ts',{ensureKysIletisimSchema:async()=>{},listKysIletisim:async()=>({gorevler:structuredClone(tasks)}),updateKysGorev:async(id,durum)=>{statusUpdates.push(id);tasks.find(t=>t.id===id).durum=durum;},updateKysGorevDetails:async(id,input)=>{updates.push(id);const t=tasks.find(t=>t.id===id);Object.assign(t,input,{terminTarihi:input.bitisTarihi});}});
global.fetch=async(url,options={})=>{
  if(url.includes('oauth2.googleapis.com'))return Response.json({access_token:'test-access'});
  const u=new URL(url),suffix=u.pathname.split('/events')[1],method=options.method||'GET';requests.push({url,method});
  if(method==='GET'&&!suffix)return Response.json({items:[...events.values()].filter(e=>!e.outsideWindow)});
  const id=suffix?decodeURIComponent(suffix.slice(1)):null;
  if(method==='GET')return events.has(id)?Response.json(events.get(id)):new Response('',{status:404});
  if(method==='DELETE'){events.delete(id);return new Response(null,{status:204});}
  if(method==='POST'){const body=JSON.parse(options.body);if(events.has(body.id))return new Response('',{status:409});const e={...body,etag:`e${++version}`};events.set(e.id,e);if(failInsertAfterCreation){failInsertAfterCreation=false;throw new Error('simulated lost response');}return Response.json(e);}
  if(method==='PATCH'){if(etagFailure){etagFailure=false;return new Response('',{status:412});}const current=events.get(id);assert.equal(options.headers['If-Match'],current.etag);const e={...current,...JSON.parse(options.body),etag:`e${++version}`};events.set(id,e);return Response.json(e);}
  throw new Error(`Unexpected request ${method} ${url}`);
};
const store=require('../lib/kysCalendarStore.ts');
(async()=>{
  reset();await store.syncCalendar(user);assert.equal(events.size,1);assert.equal(connection.links.length,1);assert.equal(await store.calendarStatus(user).then(s=>s.connected),true);await store.syncCalendar(user);assert.equal(events.size,1);assert.equal(tasks.length,1);console.log('PASS portal export, repeated sync without duplicate');
  const outbound=events.values().next().value;outbound.summary='Google değişiklik';outbound.etag='remote-2';await store.syncCalendar(user);assert.equal(tasks[0].baslik,'Google değişiklik');assert.equal(updates.length,1);console.log('PASS remote title updates portal task');
  tasks[0].baslik='Portal öncelikli';outbound.summary='Aynı anda Google';outbound.etag='remote-3';events.set(outbound.id,outbound);await store.syncCalendar(user);assert.equal(events.get(outbound.id).summary,'Portal öncelikli');console.log('PASS simultaneous changes prefer portal');
  reset();tasks=[];events.set('external',{id:'external',etag:'x1',summary:'iPhone görevi',start:{date:'2026-12-05'},end:{date:'2026-12-06'}});await store.syncCalendar(user);await store.syncCalendar(user);assert.equal(tasks.length,1);assert.equal(tasks[0].baslik,'iPhone görevi');assert.equal(tasks[0].aliciId,user.userId);console.log('PASS external events import once as assigned tasks');
  // Recover an import committed to DB before its connection mapping could be saved.
  connection.links=[];await store.syncCalendar(user);assert.equal(tasks.length,1);console.log('PASS import retry recovers existing task by unique key');
  const importedId=tasks[0].id;events.get('external').status='cancelled';await store.syncCalendar(user);assert.equal(tasks[0].durum,'Tamamlandı');assert.equal(connection.links[0].deleted,true);await store.syncCalendar(user);assert.equal(statusUpdates.filter(id=>id===importedId).length,1);console.log('PASS calendar deletion completes task once');
  reset();await store.syncCalendar(user);tasks=[];await store.syncCalendar(user);assert.equal(events.size,0);console.log('PASS portal deletion removes linked Google event');
  reset();tasks[0].olusturanId='3';await store.syncCalendar(user);const e=events.values().next().value;e.summary='Unauthorized change';e.etag='remote-edit';await store.syncCalendar(user);assert.equal(updates.length,0);assert.equal(events.get(e.id).summary,baseTask.baslik);console.log('PASS recipient cannot edit task assigned by another user');
  reset();await store.syncCalendar(user);tasks[0].baslik='Changed';etagFailure=true;await assert.rejects(()=>store.syncCalendar(user),/412/);assert.equal(locked,false);assert.match(connection.error,/412/);await store.syncCalendar(user);assert.equal(events.values().next().value.summary,'Changed');assert.equal(connection.error,undefined);console.log('PASS ETag race preserves retry and releases lock');
  reset();locked='other-worker';await store.syncCalendar(user);assert.equal(requests.length,0);console.log('PASS concurrent worker skips active lease');
  reset();failInsertAfterCreation=true;await assert.rejects(()=>store.syncCalendar(user),/lost response/);assert.equal(events.size,1);assert.equal(connection.links.length,0);await store.syncCalendar(user);await store.syncCalendar(user);assert.equal(tasks.length,1);assert.equal(events.size,1);console.log('PASS lost export response does not reimport or duplicate task');
  // Test actual message authorization rather than only UI status helpers.
  delete require.cache[path.join(root,'lib/kysIletisimStore.ts')];const actual=require('../lib/kysIletisimStore.ts');
  await assert.rejects(()=>actual.completeKysMesaj(77,user),/erişiminiz yok/);console.log('PASS completing messages requires thread membership');
  messageAllowed=true;await actual.completeKysMesaj(77,user);assert.equal(messageStatus,'Tamamlandı');
  await actual.replyKysMesaj(77,'Yeni yanıt',user);assert.equal(messageStatus,'Aktif');assert.equal(messageReplies,1);console.log('PASS message completion persists; new reply reopens conversation');
  console.log('All calendar/message checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
