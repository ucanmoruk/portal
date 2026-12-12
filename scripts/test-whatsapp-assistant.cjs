// Synthetic fixtures only: no WhatsApp, AI provider, database or customer messages.
require('./register-local-ts.cjs');
const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript'), vm = require('node:vm');
const rules = require('../lib/whatsappAssistant.ts');
const core = require('../extensions/whatsapp-assistant/core.js');
function compile(file, mocks) {
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', source)(name => name in mocks ? mocks[name] : require(name), mod, mod.exports);
  return mod.exports;
}
let signedIn = true, authorized = true, aiCalls = 0, configured = true, failAi = false, failStore = false;
const rows = [], inputs = [];
const route = compile('app/api/whatsapp-assistant/route.ts', {
  '@/lib/portalYetki': { getPortalUser: async () => signedIn ? { userId: 'test', userName: 'Test Personel', can: key => authorized && key === 'iletisim.unique-talep' } : null },
  '@/lib/crmSalesAi': { crmSalesAiConfig: async () => { if (!configured) throw new Error('missing'); return {}; } },
  '@/lib/crmAi': { requestCrmOutput: async (config, system, messages) => { aiCalls++; inputs.push({ system, messages }); if (failAi) throw new Error('provider-secret'); return { reply: 'Merhaba, ürün bilgilerini paylaşabilir misiniz?' }; } },
  '@/lib/whatsappAssistant': rules,
  '@/lib/uniqueTalepStore': {
    insertUniqueRequest: async value => { if (failStore) throw new Error('db-secret'); if (rows.some(r => r.source === value.source)) return false; rows.push({ ...structuredClone(value), id: rows.length + 1, version: 1 }); return true; },
    getUniqueRequestBySource: async source => structuredClone(rows.find(r => r.source === source) || null),
  },
});
const ctx = () => ({ chatKey: '905000000000@c.us', contact: 'Sentetik Müşteri', messages: [{ id: 'false_905000000000@c.us_A', direction: 'incoming', timestamp: '[10:00, 12.12.2026]', text: 'İki ürün için analiz fiyatı istiyoruz.' }] });
const capture = () => ({ action: 'capture', ...ctx(), companyName: 'Sentetik Firma', name: '', phone: '+90 500 000 00 00', email: '', subject: 'Analiz bilgisi', category: 'Analiz Talebi' });
const suggestion = () => ({ action: 'suggest', ...ctx(), mode: 'rewrite', intent: 'Hangi analizler lazım diye soralım.', aiConsent: true });
const post = (body, origin = 'https://portal.test', contentType = 'application/json') => route.POST(new Request('https://portal.test/api/whatsapp-assistant', { method: 'POST', headers: { origin, 'content-type': contentType }, body: JSON.stringify(body) }));
async function extensionRouting() {
  let listener, forwarded = 0, opens = 0, hasTab = true;
  const chrome = { runtime: { id: 'test-extension', onMessage: { addListener: fn => { listener = fn; } } },
    action: { onClicked: { addListener() {} } }, tabs: {
      query: async () => hasTab ? [{ id: 12 }] : [], create: async () => { opens++; return { id: 12 }; }, update: async () => {},
      sendMessage: async (id, data) => { forwarded++; assert.equal(id, 12); assert.equal(data.type, 'UNIQUE_PORTAL_REQUEST'); return { ok: true }; },
    } };
  vm.runInNewContext(fs.readFileSync('extensions/whatsapp-assistant/background.js', 'utf8'), { chrome });
  const good = { id: 'test-extension', url: 'https://web.whatsapp.com/', frameId: 0, tab: { id: 5 } };
  const req = { type: 'UNIQUE_WA_REQUEST', action: 'status' };
  for (const sender of [{ ...good, url: 'https://evil.test/' }, { ...good, frameId: 1 }, { ...good, id: 'other' }, { ...good, url: 'https://web.whatsapp.com.evil.test/' }]) assert.equal(listener(req, sender, () => assert.fail('unexpected response')), false);
  assert.equal(forwarded, 0);
  const invoke = (req, sender = good) => new Promise(resolve => listener(req, sender, resolve));
  assert.equal((await invoke(req)).ok, true); assert.equal(forwarded, 1);
  assert((await invoke({ ...req, action: 'fetch', url: 'https://evil.test/' })).error);
  assert((await invoke({ ...req, action: 'capture', payload: { action: 'suggest' } })).error); assert.equal(forwarded, 1);
  hasTab = false; assert((await invoke(req)).error.includes('açıldı')); assert.equal(opens, 1); assert.equal(forwarded, 1);
  let bridgeListener, fetches = 0;
  vm.runInNewContext(fs.readFileSync('extensions/whatsapp-assistant/portal-bridge.js', 'utf8'), {
    location: { pathname: '/iletisim/whatsapp-asistan' }, AbortSignal,
    chrome: { runtime: { id: 'test-extension', onMessage: { addListener: fn => { bridgeListener = fn; } } } },
    fetch: async (url, options) => { fetches++; assert.equal(url, '/api/whatsapp-assistant'); assert.equal(options.credentials, 'same-origin'); return Response.json({ ok: true }); },
  });
  const bridgeReq = { type: 'UNIQUE_PORTAL_REQUEST', action: 'status' };
  assert.equal(bridgeListener(bridgeReq, good, () => assert.fail()), false);
  assert.equal(bridgeListener(bridgeReq, { id: 'other' }, () => assert.fail()), false);
  const result = await new Promise(resolve => bridgeListener(bridgeReq, { id: 'test-extension' }, resolve));
  assert.equal(result.ok, true); assert.equal(fetches, 1);
}
(async () => {
  signedIn = false; assert.equal((await post(capture())).status, 401); assert.equal((await route.GET()).status, 401); signedIn = true;
  authorized = false; assert.equal((await post(capture())).status, 403); assert.equal((await route.GET()).status, 403); authorized = true;
  assert.equal((await post(capture(), 'https://web.whatsapp.com')).status, 403);
  assert.equal((await post(capture(), '')).status, 403);
  assert.equal((await post(capture(), 'https://portal.test', 'text/plain')).status, 415);
  for (const patch of [{ messages: [] }, { messages: [...ctx().messages, ...ctx().messages] }, { email: 'bad' }, { companyName: '' }, { subject: 'a\nb' }, { action: 'delete' }, { status: 'Gönderildi' }, { messages: [{ ...ctx().messages[0], text: 'a'.repeat(4001) }] }]) assert.equal((await post({ ...capture(), ...patch })).status, 400);
  assert.equal((await post({ ...suggestion(), aiConsent: false })).status, 400);
  assert.equal((await post({ ...suggestion(), intent: '' })).status, 400); assert.equal(aiCalls, 0); assert.equal(rows.length, 0);
  const status = await route.GET(); assert.equal(status.headers.get('cache-control'), 'no-store'); assert.equal((await status.json()).destination, 'Unique Talep');
  const responses = await Promise.all([post(capture()), post(capture())]); assert.deepEqual(responses.map(r => r.status).sort(), [200, 201]); assert.equal(rows.length, 1);
  const item = rows[0]; assert.equal(item.email, ''); assert.equal(item.createdBy, 'Test Personel'); assert.equal(item.status, 'Bekliyor'); assert.equal(item.mailState, 'Taslak'); assert.equal(item.offer, null); assert(item.text.includes('Telefon: +90')); assert(item.text.includes('Müşteri ([10:00')); assert(item.source.length <= 64);
  assert.equal((await post({ ...capture(), companyName: 'Different' })).status, 409);
  item.deletedAt = '2026-12-12'; assert.equal((await post(capture())).status, 409); delete item.deletedAt;
  const second = capture(); second.messages[0].id = 'false_905000000000@c.us_B'; assert.equal((await post(second)).status, 201); assert.equal(rows.length, 2);
  configured = false; assert.equal((await post(suggestion())).status, 503); configured = true;
  failAi = true; const failed = await post(suggestion()); assert.equal(failed.status, 502); assert(!(await failed.text()).includes('secret')); failAi = false;
  const concurrent = await Promise.all([post(suggestion()), post(suggestion())]); assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 429]);
  assert(inputs.at(-1).system.includes('yalnızca taslak')); assert(JSON.parse(inputs.at(-1).messages[0].content).intent.includes('analizler')); assert.equal(rows.length, 2);
  failStore = true; const failure = await post(capture()); assert.equal(failure.status, 500); assert(!(await failure.text()).includes('secret'));
  assert.equal(core.chatKey('A', 'false_905000000000@c.us_X'), '905000000000@c.us');
  assert.equal(core.sameChat({ name: 'Same', key: '1' }, { name: 'Same', key: '2' }), false);
  assert.throws(() => core.checkedMessages(ctx().messages, new Set()));
  assert.equal(core.checkedMessages(ctx().messages, new Set([ctx().messages[0].id])).length, 1);
  await extensionRouting();
  console.log('PASS WhatsApp assistant: auth, permission, same-origin, consent, input limits, safe AI failure/concurrency, idempotent capture/conflicts, no invented email, WhatsApp source, isolated bridge routing. Synthetic data only.');
})().catch(error => { console.error(error); process.exitCode = 1; });
