// Synthetic ingredients and report data. No production writes or external API calls.
require('./register-local-ts.cjs');
const fs=require('node:fs'),ts=require('typescript'),assert=require('node:assert/strict');
function load(file,mocks={}){const text=fs.readFileSync(file,'utf8').replaceAll('import.meta.url',JSON.stringify(require('node:url').pathToFileURL(require('node:path').resolve(file)).href));const js=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;const mod={exports:{}};new Function('require','module','exports',js)(n=>n in mocks?mocks[n]:require(n),mod,mod.exports);return mod.exports;}
const {reconcileUgdReport,stampUgdReport,reportInputSignatures}=require('../lib/ugdReportSnapshot.ts');
const form={RaporNo:'CURRENT_FIXTURE',Urun:'Fixture cream',FirmaID:1,A:'0,9',StabiliteRafOmruAy:'36',StabiliteAcilisAy:'6'};
const rows=[{INCIName:'AQUA',cosingId:1,inputAmount:'80',dap:100,noael:'1000'},{INCIName:'GLYCERIN',cosingId:2,inputAmount:'5',dap:100,noael:'1000'}];
const base={form,formulResults:rows,firmaAd:'Fixture company',firmaAdres:'Address',firmaTelefon:'Phone',firmaMail:'fixture@example.test'};
const catalogue=[{ID:1,INCIName:'AQUA',Regulation:''},{ID:2,INCIName:'GLYCERIN',Regulation:''},{ID:3,INCIName:'PROHIBITED FIXTURE',Regulation:'II/9'}];
const regulations=[{INCI:'SOME AQUA DERIVATIVE',YonetmelikNo:'II/3'},{INCI:'GLYCERIN DERIVATIVE',YonetmelikNo:'II/4'},{INCI:'PROHIBITED FIXTURE',YonetmelikNo:'II/9'}];
const db={request(){const params={};return{input(k,v){params[k]=v;return this;},async query(sql){
if(sql.includes('FROM rCosing'))return{recordset:catalogue};if(sql.includes('FROM rHammadde'))return{recordset:[]};
if(sql.includes('FROM rUGDYonetmelik')){assert(!/LIKE/i.test(sql),'ingredient substrings must never create a regulation match');return{recordset:sql.includes('TOP 1')?regulations.filter(r=>(params.regulation&&r.YonetmelikNo===params.regulation)||r.INCI===params.name):regulations};}return{recordset:[]};}}}};
const imports={'@/lib/db':{__esModule:true,default:Promise.resolve(db)}};
(async()=>{
const matcher=load('lib/ugdFormulaMatch.ts',imports);const matched=await matcher.matchUgdFormula([{name:'AQUA',amount:80},{name:'GLYCERIN',amount:5},{name:'PROHIBITED FIXTURE',amount:1}]);assert.equal(matched[0].YonetmelikNo,null);assert.equal(matched[1].YonetmelikNo,null);assert.equal(matched[2].YonetmelikNo,'II/9');
const enriched=await load('lib/ugdRegulationLookup.ts',imports).enrichUgdFormulaRows(rows.map(r=>({...r,Regulation:'II/999',YonetmelikNo:'II/999',Maks:'wrong'})));assert(enriched.every(r=>r.Regulation===null&&r.YonetmelikNo===null&&r.Maks===null),'stale restriction metadata must be removed');
const pdfs=[];
for(const[lang,file,fn]of [['tr','ugdReportHtml','renderUgdReportHtml'],['en','ugdReportHtmlEn','renderUgdReportHtmlEn'],['cpsr','ugdReportHtmlCpsr','renderUgdReportHtmlCpsr']]){
const render=load(`lib/${file}.ts`)[fn],generated=render({...base,language:lang});
for(const key of ['pao','stability-reasoning']){const p=generated.match(new RegExp(`<p[^>]*data-ugd-derived="${key}"[^>]*>[\\s\\S]*?<\\/p>`))[0];assert(p.includes(lang==='tr'?'36 ay':'36 months'));assert(p.includes(lang==='tr'?'6 ay':'6 months'));assert(!p.includes(lang==='tr'?'12 ay':'12 months'));}
const unspecified=render({...base,language:lang,form:{...form,StabiliteAcilisAy:'',StabiliteRafOmruAy:''}});assert(unspecified.includes(lang==='tr'?'PAO): belirtilmedi':'PAO) is not specified'));
const oldForm={...form,StabiliteRafOmruAy:'12',StabiliteAcilisAy:'12'};
const oldRows=rows.map(r=>({...r,YonetmelikNo:'II/999',Regulation:'II/999'}));
const old=render({...base,form:oldForm,formulResults:oldRows,language:lang}).replace('</section>','<p>MANUAL_NOTE_PRESERVED</p></section>');
const updated=reconcileUgdReport(old,generated,form,rows,lang==='cpsr');assert(updated.includes('MANUAL_NOTE_PRESERVED'));assert(!updated.includes('II/999'));
const manual=stampUgdReport(generated.replace('</section>','<p>EDITOR_LATEST_CHANGE</p></section>').replace(/<td class="num">80<\/td>/,'<td class="num">77.123</td>'),form,rows);
assert.equal(reconcileUgdReport(manual,generated,form,rows,lang==='cpsr'),manual,'unchanged formula must preserve direct report edits');
const nextRows=[{...rows[0],inputAmount:'75'},rows[1]];
const changed=reconcileUgdReport(manual,render({...base,formulResults:nextRows,language:lang}),form,nextRows,lang==='cpsr');assert(changed.includes('EDITOR_LATEST_CHANGE'));assert(!changed.includes('77.123'));assert(changed.includes('>75</td>'));
pdfs.push({lang,html:updated});
}
assert.deepEqual(reportInputSignatures(form,rows),reportInputSignatures({...form,A:0.9,FirmaID:1},rows.map(r=>({INCIName:r.INCIName,HammaddeID:r.cosingId,Miktar:r.inputAmount,DaP:r.dap,Noael:r.noael}))), 'DB row aliases must not invalidate manual report edits');
// Both explicit editor HTML and stored HTML must reconcile against the current form.
let savedHtml=stampUgdReport(load('lib/ugdReportHtml.ts').renderUgdReportHtml({...base,form:{...form,StabiliteAcilisAy:'12'},language:'tr'}),{...form,StabiliteAcilisAy:'12'},rows),output='';
const api=load('app/api/urunler/rapor-sablon/route.ts',{'next-auth':{getServerSession:async()=>({user:{}})},'@/lib/auth':{authOptions:{}},'@/lib/db':{__esModule:true,default:Promise.resolve(db),cosmoPool:Promise.resolve(db)},'@/lib/ugdLiveReportStore':{loadLiveReport:async()=>({headHtml:savedHtml.match(/<head[^>]*>([\s\S]*?)<\/head>/)[1],bodyHtml:savedHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/)[1]})},'@/lib/ugdRegulationLookup':{enrichUgdFormulaRows:async r=>r},'@/lib/chromiumPdf':{renderHtmlToPdf:async html=>{output=html;return Buffer.from('%PDF-fixture')}},'html-to-docx':async()=>Buffer.from('fixture')});
for(const explicit of [false,true]){const response=await api.POST(new Request('https://portal.test/api/urunler/rapor-sablon?format=pdf&language=tr',{method:'POST',body:JSON.stringify({...base,recordId:49205,editedHtml:explicit?savedHtml:''})}));assert.equal(response.status,200);assert(output.includes('PAO): 6 ay'));}
if(process.argv.includes('--pdf')){
  const {chromium}=require('C:/Users/dazzl/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');fs.mkdirSync('output/ugd-current-report',{recursive:true});
  try {for(const fixture of pdfs){const page=await browser.newPage();await page.setContent(fixture.html);const bytes=new Uint8Array(await page.pdf({format:'A4',printBackground:true,margin:{top:'20mm',bottom:'18mm',left:'14mm',right:'14mm'}}));fs.writeFileSync(`output/ugd-current-report/current-${fixture.lang}.pdf`,bytes);const pdf=await pdfjs.getDocument({data:bytes,useSystemFonts:true}).promise;let text='';for(let i=1;i<=pdf.numPages;i++)text+=(await(await pdf.getPage(i)).getTextContent()).items.map(x=>x.str).join(' ');assert(text.includes(fixture.lang==='tr'?'36 ay':'36 months'));assert(text.includes(fixture.lang==='tr'?'6 ay':'6 months'));assert(text.includes('MANUAL_NOTE_PRESERVED'));assert(!text.includes('II/999'));await pdf.destroy();await page.close();}}
  finally{await browser.close();}
}
console.log('PASS current reports: exact regulation matching, stale metadata cleanup, TR/EN/CPSR shelf/PAO fields, legacy refresh, preserved manual edits, changed formula and shared saved/explicit output; optional real PDF text. No production writes.');
})().catch(e=>{console.error(e);process.exitCode=1});
