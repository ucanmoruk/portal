const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
let authenticated = true, owned = true, uploads = 0;
const queries = [];
const pool = { request() {
  const inputs = {};
  return { input(key, value) { inputs[key] = value; return this; }, async query(sql) {
    queries.push({ sql, inputs });
    if (sql.includes('FROM NKR')) return { recordset: owned ? [{ ID: 7, Ad: 'Ürün' }] : [] };
    if (sql.includes('MAX(')) return { recordset: [{ mx: 100 }] };
    return { recordset: [{ ID: 42 }] };
  } };
} };
const imports = {
  'next-auth': { getServerSession: async () => authenticated ? { user: { userId: 2 } } : null },
  '@/lib/auth': { authOptions: {} }, '@/lib/db': { cosmoPool: Promise.resolve(pool) },
  '@/lib/mysqlCompat': { hasMysqlConfig: () => true },
  '@/lib/belgeUrun': { ensureBelgeUrunSchema: async () => {} },
  '@/lib/raporPdfUpload': { isRaporFtpConfigured: () => true, uploadRaporPdfToFtp: async () => { uploads++; return { publicUrl: 'https://example.com/test.pdf' }; } },
};
function load(file) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText,
    { module: mod, exports: mod.exports, require: n => imports[n] || require(n), Response, File, FormData, Buffer, URL, console });
  return mod.exports;
}
function request(item) {
  const data = new FormData();
  data.append('files', new File(['%PDF-test'], 'test.pdf'));
  data.append('meta', JSON.stringify({ firmaId: 12, items: [item] }));
  return { formData: async () => data };
}
(async () => {
  const route = load('app/api/musteriler/belge-yukle/route.ts');
  const lookup = load('app/api/musteriler/belge-yukle/urunler/route.ts');
  authenticated = false;
  assert.equal((await route.POST(request({ nkrId: 7 }))).status, 401);
  assert.equal((await lookup.GET({ url: 'http://local?firmaId=12' })).status, 401);
  authenticated = true;
  assert.equal((await lookup.GET({ url: 'http://local?firmaId=0' })).status, 400);
  assert.equal((await lookup.GET({ url: 'http://local?firmaId=12&search=cream' })).status, 200);
  assert.equal(queries.at(-1).inputs.firmaId, 12);
  assert.match(queries.at(-1).sql, /Firma_ID = @firmaId/);
  owned = false;
  assert.equal((await route.POST(request({ nkrId: 7 }))).status, 400);
  assert.equal(uploads, 0);
  owned = true;
  assert.equal((await route.POST(request({ nkrId: 7, onayToken: 'TOKEN' }))).status, 400);
  assert.equal((await route.POST(request({ nkrId: -1 }))).status, 400);
  assert.equal(uploads, 0);
  assert.equal((await route.POST(request({ nkrId: 7 }))).status, 200);
  assert.equal(queries.at(-1).inputs.nkrId, 7);
  assert.match(queries.at(-1).sql, /YukleyenID, NKRID/);
  assert.equal((await route.POST(request({}))).status, 200);
  assert.equal(queries.at(-1).inputs.nkrId, null);
  console.log('PASS: authentication, company-scoped lookup, ownership validation before FTP, token conflict, persisted product and optional selection');
})().catch(error => { console.error(error); process.exitCode = 1; });
