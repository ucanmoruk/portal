// Offline tests: transaction rollback, ownership, permissions and optional association.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
let mysql = true, state, fail = false, committed = false, rolledBack = false;
const fixture = () => ({
  10: { ID: 10, Seri: 'Spektrotek', TalepTuru: 'Sipariş', Durum: 'Onay Bekliyor', SatinAlmaTalepID: null },
  20: { ID: 20, Seri: 'Spektrotek', TalepTuru: 'Satın Alma', Durum: 'İşleme Alındı', TalepNo: 'SA1001', FirmaAdi: 'Supplier' },
});
function request(data) {
  const p = {};
  return { input(k, v) { p[k] = v; return this; }, async query(sql) {
    if (sql.includes('INNER JOIN KysTalep')) {
      const order = data[p.ID], purchase = data[order?.SatinAlmaTalepID];
      return { recordset: purchase && purchase.Seri === order.Seri && purchase.Durum !== 'Silindi' ? [purchase] : [] };
    }
    if (sql.startsWith('SELECT')) {
      assert(mysql ? sql.includes('FOR UPDATE') : sql.includes('UPDLOCK,HOLDLOCK'));
      return { recordset: data[p.ID] ? [data[p.ID]] : [] };
    }
    if (sql.startsWith('UPDATE')) { if (fail) throw Error('write failed'); data[p.ID].SatinAlmaTalepID = p.PurchaseID; return { recordset: [] }; }
    throw Error(sql);
  } };
}
const pool = { request: () => request(state), async transaction() {
  let working;
  return { async begin() { working = structuredClone(state); }, request: () => request(working),
    async commit() { committed = true; state = working; }, async rollback() { rolledBack = true; } };
} };
function load(file, imports) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText,
    { module: mod, exports: mod.exports, Response, console, require: name => { if (name in imports) return imports[name]; throw Error(name); } });
  return mod.exports;
}
const store = load('lib/kysOrderPurchase.ts', { '@/lib/db': { cosmoPool: Promise.resolve(pool) }, '@/lib/mysqlCompat': { hasMysqlConfig: () => mysql }, '@/lib/kysStore': { ensureKysSchema: async () => {} } });
(async () => {
  for (mysql of [true, false]) {
    state = fixture(); committed = false;
    await store.linkKysOrderPurchase(10, 20);
    assert(committed); assert.equal(state[10].SatinAlmaTalepID, 20);
    assert.equal((await store.getKysOrderPurchase(10)).talepNo, 'SA1001');
    await store.linkKysOrderPurchase(10, null);
    assert.equal(state[10].SatinAlmaTalepID, null);
    assert.equal(await store.getKysOrderPurchase(10), null);
    for (const mutate of [s => s[20].Seri = 'Root', s => s[20].TalepTuru = 'Sipariş', s => s[20].Durum = 'İptal', s => s[20].Durum = 'Silindi', s => delete s[20], s => s[10].TalepTuru = 'Satın Alma', s => s[10].Durum = 'Silindi']) {
      state = fixture(); mutate(state); const before = structuredClone(state); rolledBack = false;
      await assert.rejects(store.linkKysOrderPurchase(10, 20)); assert(rolledBack); assert.deepEqual(state, before);
    }
    state = fixture();
    for (const id of [10, -1, '20', undefined]) await assert.rejects(store.linkKysOrderPurchase(10, id));
    const before = structuredClone(state); fail = true;
    await assert.rejects(store.linkKysOrderPurchase(10, 20), /write failed/); fail = false; assert.deepEqual(state, before);
  }
  let user = { firmalar: ['Spektrotek'], can: () => true }, calls = 0;
  const route = load('app/api/kys/talepler/[id]/route.ts', {
    '@/lib/kysSupplierMail': {}, 'next-auth': { getServerSession: async () => ({ user: {} }) }, '@/lib/auth': { authOptions: {} },
    '@/lib/kysStore': { getKysRequestDetail: async () => ({ talep: { seri: 'Spektrotek' } }) },
    '@/lib/portalYetki': { getPortalUser: async () => user }, '@/lib/kysPurchaseWorkflow': {},
    '@/lib/kysOrderPurchase': { linkKysOrderPurchase: async () => { calls++; } },
  });
  const req = { json: async () => ({ islem: 'siparis-satin-alma', satinAlmaId: 20 }) }, ctx = { params: Promise.resolve({ id: '10' }) };
  user.can = key => !key.includes('satin-alma-gecmisi');
  assert.equal((await route.PATCH(req, ctx)).status, 403); assert.equal(calls, 0);
  user.can = () => true; user.firmalar = ['Root'];
  assert.equal((await route.PATCH(req, ctx)).status, 403); assert.equal(calls, 0);
  user.firmalar = ['Spektrotek']; assert.equal((await route.PATCH(req, ctx)).status, 200); assert.equal(calls, 1);
  console.log('PASS: MySQL/MSSQL matching, unlink, invalid targets, same-series validation, rollback and API permissions');
})().catch(e => { console.error(e); process.exitCode = 1; });
