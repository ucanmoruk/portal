// Isolated API/store checks: no network, SMTP, credentials or production writes.
const fs = require('node:fs'), ts = require('typescript'), assert = require('node:assert/strict');
function compile(file, mocks) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', code)(name => mocks[name] || require(name), mod, mod.exports);
  return mod.exports;
}
const rows = [], participants = [], attachments = [], archives = [];
let currentUser = { userId: 'sender', userName: 'Sender', can: () => true, keys: [], isAdmin: false }, failFile = false, rolledBack = false;
const visible = (message, user) => participants.some(p => p.ThreadID === (message.KonusmaID || message.ID) && p.UserID === user);
const result = recordset => ({ recordset, rowsAffected: [1] });
function request() {
  const args = {};
  return { input(key, value) { args[key] = value; return this; }, async query(sql) {
    sql = sql.trim();
    if (/^(CREATE|ALTER|IF|INSERT IGNORE INTO KysIletisimKatilimci\s+SELECT)/.test(sql)) return result([]);
    if (sql.startsWith('INSERT INTO KysIletisimEk')) {
      if (failFile) throw Error('file insert failed'); attachments.push({ ...args }); return result([]);
    }
    if (sql.startsWith('INSERT INTO KysIletisim ')) {
      const row = { ID: rows.length + 1, Tur: 'Mesaj', Baslik: args.Baslik, Icerik: args.Icerik, OlusturanID: args.OlusturanID, OlusturanAd: args.OlusturanAd, AliciID: args.AliciID, AliciAd: args.AliciAd, KonusmaID: args.ThreadID || null, Durum: 'Aktif', CreatedAt: new Date().toISOString() };
      rows.push(row); return result([{ ID: row.ID }]);
    }
    if (sql.startsWith('UPDATE KysIletisim SET KonusmaID')) { rows.find(r => r.ID === args.ID).KonusmaID = args.ID; return result([]); }
    if (sql.startsWith('INSERT IGNORE INTO KysIletisimKatilimci')) { participants.push({ ...args, ID: participants.length + 1 }); return result([]); }
    if (sql.startsWith('SELECT TOP 1 * FROM KysIletisim')) return result(rows.filter(r => r.KonusmaID === args.ID));
    if (sql.startsWith('SELECT TOP 1 ID FROM KysIletisimKatilimci')) return result(participants.filter(p => p.ThreadID === args.ThreadID && p.UserID === args.UserID));
    if (sql.startsWith('SELECT KullaniciAd')) return result(participants.filter(p => p.ThreadID === args.ThreadID && p.UserID !== args.UserID).map(p => ({ KullaniciAd: p.UserName })));
    if (sql.startsWith('INSERT IGNORE INTO KysIletisimArsiv')) { archives.push({ ...args }); return result([]); }
    if (sql.startsWith('DELETE FROM KysIletisimArsiv')) { for (let i = archives.length - 1; i >= 0; i--) if (archives[i].ThreadID === args.ThreadID && (!args.UserID || archives[i].UserID === args.UserID)) archives.splice(i, 1); return result([]); }
    if (sql.startsWith('SELECT TOP 1 e.DosyaAdi')) return result(attachments.filter(f => f.ID === args.ID && visible(rows.find(r => r.ID === f.MesajID), args.UserID)));
    if (sql.startsWith('SELECT e.ID')) return result(attachments.filter(f => visible(rows.find(r => r.ID === f.MesajID), args.UserID)).map(({ Dosya, ...metadata }) => metadata));
    if (sql.startsWith('SELECT i.*')) return result(rows.filter(r => visible(r, args.UserID)));
    if (sql.startsWith('SELECT IcerikID') || sql.startsWith('SELECT GorevID')) return result([]);
    if (sql.startsWith('SELECT KonusmaID FROM KysIletisimArsiv')) return result(archives.filter(a => a.UserID === args.UserID).map(a => ({ KonusmaID: a.ThreadID })));
    if (sql.startsWith('SELECT KonusmaID,KullaniciID')) return result(participants.map(p => ({ KonusmaID: p.ThreadID, KullaniciID: p.UserID, KullaniciAd: p.UserName })));
    throw Error('Unhandled query: ' + sql);
  } };
}
const pool = { request, async transaction() {
  const snapshot = [rows.map(r => ({ ...r })), participants.map(r => ({ ...r })), attachments.map(r => ({ ...r })), archives.map(r => ({ ...r }))];
  return { request, async begin() {}, async commit() {}, async rollback() { rolledBack = true; [rows, participants, attachments, archives].forEach((list, i) => list.splice(0, list.length, ...snapshot[i])); } };
} };
const mocks = { '@/lib/db': { cosmoPool: Promise.resolve(pool) }, '@/lib/mysqlCompat': { hasMysqlConfig: () => true }, '@/lib/portalYetki': { getPortalUser: async () => currentUser } };
const files = compile('lib/kysMessageFiles.ts', mocks);
mocks['@/lib/kysMessageFiles'] = files;
mocks['@/lib/kysTaskPlanning'] = compile('lib/kysTaskPlanning.ts', mocks);
mocks['@/lib/kysMessageReply'] = compile('lib/kysMessageReply.ts', mocks);
const store = compile('lib/kysIletisimStore.ts', mocks); mocks['@/lib/kysIletisimStore'] = store;
const api = compile('app/api/kys/iletisim/route.ts', mocks);
const download = compile('app/api/kys/iletisim/dosyalar/[id]/route.ts', mocks);
(async () => {
  await assert.rejects(files.parseMessageFiles([new File(['x'], 'evil.exe')]), /PDF/);
  await assert.rejects(files.parseMessageFiles([new File([Buffer.alloc(5 * 1024 * 1024 + 1)], 'large.pdf')]), /5 MB/);
  const bytes = Buffer.from('fixture attachment bytes');
  const body = new FormData(); body.set('data', JSON.stringify({ tur: 'Mesaj', baslik: 'Attachment test', icerik: '', aliciIds: ['recipient'], aliciAdlar: ['Recipient'] }));
  body.append('files', new File([bytes], 'report.pdf'));
  const created = await api.POST(new Request('https://test/api/kys/iletisim', { method: 'POST', body }));
  assert.equal(created.status, 201); const { id } = await created.json();
  assert.equal(attachments.length, 1); assert.deepEqual(attachments[0].Dosya, bytes);
  const data = await store.listKysIletisim(currentUser);
  assert.equal(data.mesajlar[0].messages[0].ekler[0].name, 'report.pdf');
  assert.ok(!JSON.stringify(data).includes('fixture attachment bytes'), 'Lists must only expose file metadata');
  const fileId = attachments[0].ID;
  const context = { params: Promise.resolve({ id: fileId }) };
  currentUser = { ...currentUser, userId: 'outsider' };
  assert.equal((await download.GET(new Request('https://test'), context)).status, 404);
  await assert.rejects(store.replyKysMesaj(id, 'not allowed', currentUser), /erişiminiz yok/);
  currentUser = { ...currentUser, userId: 'recipient' };
  const received = await download.GET(new Request('https://test'), context);
  assert.equal(received.status, 200); assert.deepEqual(Buffer.from(await received.arrayBuffer()), bytes);
  assert.equal(received.headers.get('cache-control'), 'private, no-store');
  const completed = await api.PATCH(new Request('https://test/api/kys/iletisim', { method: 'PATCH', body: JSON.stringify({ islem: 'mesaj-tamamla', konusmaId: id }) }));
  assert.equal(completed.status, 200); assert.equal((await store.listKysIletisim(currentUser)).arsivMesajlar.length, 1);
  await store.replyKysMesaj(id, '', currentUser, [{ name: 'answer.txt', mime: 'text/plain', data: Buffer.from('reply') }]);
  assert.equal(attachments.length, 2); assert.equal((await store.listKysIletisim(currentUser)).arsivMesajlar.length, 0);
  const count = rows.length; failFile = true;
  await assert.rejects(store.replyKysMesaj(id, 'rollback', currentUser, [{ name: 'fail.txt', mime: 'text/plain', data: Buffer.from('fail') }]), /file insert failed/);
  assert.ok(rolledBack); assert.equal(rows.length, count, 'A failed attachment must roll back the message');
  currentUser = null;
  assert.equal((await download.GET(new Request('https://test'), context)).status, 401);
  console.log('PASS: multipart file-only messages, limits/types, metadata-only lists, participant-only downloads, completion/archive, reply restoration and atomic rollback. No real database was accessed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
