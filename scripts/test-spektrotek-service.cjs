require('./register-local-ts.cjs');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const mock=(file,exports)=>{const id=require.resolve(path.resolve(file));require.cache[id]={id,filename:id,loaded:true,exports}};
const {serviceInput,serviceMailInput,serviceDetails,serviceReportDocument}=require('../lib/spektrotek/serviceReport.ts');
const key='0eaa753b-a47b-4bd6-8cd7-b32df4198944';
const input={requestKey:key,date:'2026-12-27',device:'Test cihazı',workDone:'İşlem <script> & bulgular',serial:'X123',technician:'Test Teknisyen',parts:'Parça A',issue:'Bildirilen arıza',recommendations:'Tekrar kontrol',serviceType:'Bakım',status:'Takip gerekiyor',contact:'Yetkili',location:'Müşteri laboratuvarı',nextServiceDate:'2027-06-27'};
assert(serviceInput.safeParse(input).success);
assert(!serviceInput.safeParse({...input,date:'2026-02-30'}).success);
assert(!serviceInput.safeParse({...input,device:'   '}).success);
assert(!serviceInput.safeParse({...input,requestKey:'bad'}).success);
assert(serviceInput.safeParse({...input,device:'x'.repeat(300),technician:'y'.repeat(200)}).success);
assert(!serviceInput.safeParse({...input,device:'x'.repeat(301)}).success);
assert.equal(serviceDetails('broken').status,'Tamamlandı');
assert(!serviceMailInput.safeParse({requestKey:key,to:['not-email'],subject:'test'}).success);
assert(!serviceMailInput.safeParse({requestKey:key,to:['a@example.com'],subject:'Header\r\nBcc: a@example.com'}).success);
let saved=[],jobs=[],smtpCalls=0,pdfCalls=0,mode='success';
const pool={request(){const args={};return {input(k,v){args[k]=v;return this},async query(sql){
 if(sql.startsWith('SHOW COLUMNS'))return {recordset:[{Field:'DetailsJson'}]};
 if(sql.startsWith('SELECT * FROM RootTedarikci'))return {recordset:[{ID:7,Ad:'Test Firma',Kimin:'Spektrotek'}]};
 if(sql.startsWith('SELECT ID,CustomerID FROM SktCrmService'))return {recordset:saved.filter(r=>r.RequestKey===args.Key)};
 if(sql.startsWith('UPDATE SktCrmService SET')){
   assert.match(sql,/WHERE ID=@ServiceID AND CustomerID=@Customer/);
   const row=saved.find(r=>r.ID===args.ServiceID&&r.CustomerID===args.Customer);
   if(row)Object.assign(row,args);
   return {rowsAffected:[row?1:0]};
 }
 if(sql.startsWith('INSERT INTO SktCrmService (')){if(saved.some(r=>r.RequestKey===args.Key))throw Error('duplicate');saved.push({ID:11,CustomerID:args.Customer,RequestKey:args.Key,...args});return {recordset:[]};}
 if(sql.startsWith('SELECT ServiceID,PayloadHash,Status'))return {recordset:jobs.filter(r=>r.RequestKey===args.Key)};
 if(sql.startsWith('INSERT INTO SktCrmServiceMail')){if(jobs.some(r=>r.RequestKey===args.Key))throw Error('duplicate');jobs.push({ServiceID:args.Service,PayloadHash:args.Hash,RequestKey:args.Key,Status:'Hazırlanıyor'});return {recordset:[]};}
 if(sql.startsWith('UPDATE SktCrmServiceMail')){jobs.find(r=>r.RequestKey===args.Key).Status=args.Status;return {recordset:[]};}
 return {recordset:[]};
 }}}};
mock('lib/db.ts',{__esModule:true,default:Promise.resolve(pool),cosmoPool:Promise.resolve(pool)});
mock('lib/mysqlCompat.ts',{hasMysqlConfig:()=>true});
mock('lib/spektrotek/customerAliases.ts',{resolveCustomerId:async id=>id});
mock('lib/settings.ts',{getAllSettings:async()=>({MAIL_HOST:'smtp.example.com',MAIL_USER:'test@example.com',MAIL_PASS:'test'})});
require('nodemailer').createTransport=()=>({sendMail:async p=>{smtpCalls++;assert.equal(p.from,'servis@spektrotek.com');assert.equal(p.attachments[0].contentType,'application/pdf');assert.equal(p.to[0],'recipient@example.com');if(mode==='uncertain')throw Error('socket timeout');return {accepted:p.to.concat(p.cc),rejected:[]}}});
(async()=>{
 const {saveService}=require('../lib/spektrotek/customerWorkspace.ts');
 assert.equal(await saveService(7,input,'2'),11);assert.equal(await saveService(7,input,'2'),11);assert.equal(saved.length,1);
 const revision={...input,serviceId:11,workDone:'Düzeltme',status:'Tamamlandı'};
 assert.equal(await saveService(7,revision,'3'),11);
 assert.equal(saved[0].Work,revision.workDone);
 assert.equal(JSON.parse(saved[0].Details).status,revision.status);
 assert.equal(saved[0].RequestKey,key);
 await assert.rejects(saveService(7,{...revision,serviceId:12},'3'));
 await assert.rejects(saveService(7,{...revision,serviceId:null},'3'));
 assert.equal(saved.length,1);
 assert.equal(JSON.parse(saved[0].Details).recommendations,'Tekrar kontrol');
 const data={report:{ID:11,CustomerID:7,ReportDate:input.date,Device:input.device,SerialNo:input.serial,WorkDone:input.workDone,Parts:input.parts,Technician:input.technician,DetailsJson:JSON.stringify(input)},customer:{name:'Test Firma',address:'Test Adres'}};
 const html=serviceReportDocument(data.report,data.customer,'data:image/png;base64,');
 assert(html.includes('Servis Raporu'));assert(html.includes('SR-11'));assert(html.includes('&lt;script&gt;'));assert(!html.includes('<script>'));assert(html.includes('Takip gerekiyor'));assert(html.includes('27.06.2027'));
 fs.mkdirSync('tmp/pdfs',{recursive:true});fs.writeFileSync('tmp/pdfs/service-report-test.html',html);
 mock('lib/spektrotek/serviceStore.ts',{servicePdf:async()=>{pdfCalls++;if(mode==='pdf-failure')throw Error('PDF unavailable');return Buffer.from('%PDF-test')}});
 const {sendServiceMail}=require('../lib/spektrotek/serviceMail.ts');
 const mail={requestKey:key,to:['recipient@example.com'],subject:'Servis raporu',message:'Test',cc:[]};
 assert.equal((await sendServiceMail(data,mail,'2')).status,'Gönderildi');
 assert.equal((await sendServiceMail(data,mail,'2')).status,'Gönderildi');assert.equal(smtpCalls,1);assert.equal(pdfCalls,1);
 await assert.rejects(sendServiceMail(data,{...mail,subject:'Different'},'2'));
 mode='uncertain';const uncertain={...mail,requestKey:'95d60722-ea5a-4ef8-a310-b76213df818a'};
 assert.equal((await sendServiceMail(data,uncertain,'2')).status,'Belirsiz');await sendServiceMail(data,uncertain,'2');assert.equal(smtpCalls,2);
 mode='pdf-failure';await assert.rejects(sendServiceMail(data,{...mail,requestKey:'72362289-1a70-4d88-9cf2-cfbb78b5ce36'},'2'));assert.equal(jobs.at(-1).Status,'Hata');assert.equal(smtpCalls,2);
 console.log('PASS: date/length validation, legacy details, saved report ID, duplicate-safe save/mail, PDF escaping, SMTP success/ambiguity, PDF failure without SMTP. No real mail sent.');
})().catch(e=>{console.error(e);process.exitCode=1});
