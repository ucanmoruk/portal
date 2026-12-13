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
let signedIn = true, authorized = true, aiCalls = 0, configured = true, failAi = false, failStore = false, failCatalog = false, aiOutput = { reply: 'Merhaba, ürün bilgilerini paylaşabilir misiniz?', missingInfo: [] };
const rows = [], inputs = [];
const route = compile('app/api/whatsapp-assistant/route.ts', {
  '@/lib/portalYetki': { getPortalUser: async () => signedIn ? { userId: 'test', userName: 'Test Personel', can: key => authorized && key === 'iletisim.unique-talep' } : null },
  '@/lib/crmSalesAi': { crmSalesAiConfig: async () => { if (!configured) throw new Error('missing'); return {}; } },
  '@/lib/crmAi': { requestCrmOutput: async (config, system, messages) => { aiCalls++; inputs.push({ system, messages }); if (failAi) throw new Error(failAi === true ? 'provider-secret' : failAi); return aiOutput; } },
  '@/lib/crmKnowledgeStore': { getCrmKnowledge: async () => { if (failCatalog) throw new Error('db'); return { content: { rules: 'Numune kabul: hafta içi 09-17.', serviceNotes: '', aliases: '', examples: '' } }; } },
  '@/lib/crmCatalog': { getCrmCatalog: async () => { if (failCatalog) throw new Error('db'); return { services: [
    { ID: 1, Ad: 'Mikrobiyolojik Analiz (Challenge Test)', Fiyat: 999, ParaBirimi: 'EUR', Metot: 'ISO 11930', Matriks: 'Kozmetik', Sure: '28 gün', Akreditasyon: 'Var' },
    { ID: 2, Ad: 'Ağır Metal Analizi', Fiyat: 50, ParaBirimi: 'EUR', Metot: 'ICP-MS', Matriks: 'Kozmetik', Sure: '7 gün', Akreditasyon: '' },
  ], packages: [{ ID: 9, Ad: 'Stabilite Paketi', serviceIds: [] }] }; } },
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
  let listener, forwarded = 0, opens = 0, hasTab = true, ready = true, reloads = 0, actionFails = false, loggedOut = false;
  const chrome = { runtime: { id: 'test-extension', onMessage: { addListener: fn => { listener = fn; } } },
    action: { onClicked: { addListener() {} } }, tabs: {
      query: async () => hasTab ? [{ id: 12 }] : [], create: async () => { opens++; return { id: 12, status: 'loading' }; }, update: async () => {},
      reload: async () => { reloads++; if(!loggedOut)ready=true; }, get: async () => ({url:loggedOut?'https://lab.uniqueanalyse.com/login':'https://lab.uniqueanalyse.com/iletisim/whatsapp-asistan'}),
      sendMessage: async (id, data) => { assert.equal(id, 12); if(data.type==='UNIQUE_PORTAL_PING'){if(!ready)throw new Error('No receiver');return {ready:true};} forwarded++; assert.equal(data.type, 'UNIQUE_PORTAL_REQUEST'); if(actionFails)throw new Error('Channel closed'); return { ok: true }; },
    } };
  vm.runInNewContext(fs.readFileSync('extensions/whatsapp-assistant/background.js', 'utf8'), { chrome, URL, setTimeout:fn=>setTimeout(fn,0) });
  const good = { id: 'test-extension', url: 'https://web.whatsapp.com/', frameId: 0, tab: { id: 5 } };
  const req = { type: 'UNIQUE_WA_REQUEST', action: 'status' };
  for (const sender of [{ ...good, url: 'https://evil.test/' }, { ...good, frameId: 1 }, { ...good, id: 'other' }, { ...good, url: 'https://web.whatsapp.com.evil.test/' }]) assert.equal(listener(req, sender, () => assert.fail('unexpected response')), false);
  assert.equal(forwarded, 0);
  const invoke = (req, sender = good) => new Promise(resolve => listener(req, sender, resolve));
  assert.equal((await invoke(req)).ok, true); assert.equal(forwarded, 1);
  assert((await invoke({ ...req, action: 'fetch', url: 'https://evil.test/' })).error);
  assert((await invoke({ ...req, action: 'capture', payload: { action: 'suggest' } })).error); assert.equal(forwarded, 1);
  hasTab = false; assert.equal((await invoke(req)).ok,true); assert.equal(opens, 1); assert.equal(forwarded, 2);hasTab=true;
  ready=false;assert.equal((await invoke(req)).ok,true);assert.equal(reloads,1);assert.equal(forwarded,3);
  actionFails=true;assert((await invoke({...req,action:'capture',payload:{action:'capture'}})).error.includes('sonucu'));assert.equal(forwarded,4);actionFails=false;
  loggedOut=true;ready=false;assert((await invoke(req)).error.includes('oturumunuz kapalı'));assert.equal(forwarded,4);
  let bridgeListener, fetches = 0;
  vm.runInNewContext(fs.readFileSync('extensions/whatsapp-assistant/portal-bridge.js', 'utf8'), {
    location: { pathname: '/iletisim/whatsapp-asistan' }, AbortSignal,
    chrome: { runtime: { id: 'test-extension', onMessage: { addListener: fn => { bridgeListener = fn; } } } },
    fetch: async (url, options) => { fetches++; assert.equal(url, '/api/whatsapp-assistant'); assert.equal(options.credentials, 'same-origin'); return Response.json({ ok: true }); },
  });
  const bridgeReq = { type: 'UNIQUE_PORTAL_REQUEST', action: 'status' };
  assert.equal(bridgeListener(bridgeReq, good, () => assert.fail()), false);
  assert.equal(bridgeListener(bridgeReq, { id: 'other' }, () => assert.fail()), false);
  const pong=await new Promise(resolve=>bridgeListener({type:'UNIQUE_PORTAL_PING'},{id:'test-extension'},resolve));assert.equal(pong.ready,true);assert.equal(fetches,0);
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
  { const { aiConsent, ...noConsent } = suggestion(); assert.equal((await post(noConsent)).status, 200); aiCalls--; inputs.pop(); }
  // cPanel proxy: Next sees an internal http URL while the browser sends the public origin.
  const proxied = await route.POST(new Request('http://127.0.0.1:3000/api/whatsapp-assistant', { method: 'POST', headers: { origin: 'https://lab.uniqueanalyse.com', 'content-type': 'application/json' }, body: JSON.stringify(suggestion()) }));
  assert.equal(proxied.status, 200); aiCalls--; inputs.pop();
  assert.equal((await route.POST(new Request('http://127.0.0.1:3000/api/whatsapp-assistant', { method: 'POST', headers: { origin: 'https://web.whatsapp.com', 'content-type': 'application/json' }, body: JSON.stringify(suggestion()) }))).status, 403);
  assert.equal((await post({ ...suggestion(), intent: '' })).status, 400); assert.equal(aiCalls, 0); assert.equal(rows.length, 0);
  const status = await route.GET(); assert.equal(status.headers.get('cache-control'), 'no-store'); assert.equal((await status.json()).destination, 'Unique Talep');
  const responses = await Promise.all([post(capture()), post(capture())]); assert.deepEqual(responses.map(r => r.status).sort(), [200, 201]); assert.equal(rows.length, 1);
  const item = rows[0]; assert.equal(item.email, ''); assert.equal(item.createdBy, 'Test Personel'); assert.equal(item.status, 'Bekliyor'); assert.equal(item.mailState, 'Taslak'); assert.equal(item.offer, null); assert(item.text.includes('Telefon: +90')); assert(item.text.includes('Müşteri ([10:00')); assert(item.source.length <= 64);
  assert.equal((await post({ ...capture(), companyName: 'Different' })).status, 409);
  item.deletedAt = '2026-12-12'; assert.equal((await post(capture())).status, 409); delete item.deletedAt;
  const second = capture(); second.messages[0].id = 'false_905000000000@c.us_B'; assert.equal((await post(second)).status, 201); assert.equal(rows.length, 2);
  configured = false; assert.equal((await post(suggestion())).status, 503); configured = true;
  failAi = true; const failed = await post(suggestion()); assert.equal(failed.status, 502); assert(!(await failed.text()).includes('secret')); failAi = false;
  failAi = 'Claude isteği başarısız (HTTP 404). API anahtarı, model erişimi ve kullanım limitini kontrol edin.'; const visible = await post(suggestion()); assert.equal(visible.status, 502); assert((await visible.json()).error.includes('HTTP 404')); failAi = false;
  const concurrent = await Promise.all([post(suggestion()), post(suggestion())]); assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 429]);
  assert(inputs.at(-1).system.includes('yalnızca taslak')); assert(JSON.parse(inputs.at(-1).messages[0].content).intent.includes('analizler')); assert.equal(rows.length, 2);
  // Reply context: history, knowledge and only matching catalog services, never prices.
  const history = [{ id: 'H1', direction: 'outgoing', timestamp: '[09:00]', text: 'Merhaba, nasıl yardımcı olabiliriz?' }, { id: 'H2', direction: 'incoming', timestamp: '[09:05]', text: 'Şampuan için mikrobiyoloji testi yapıyor musunuz?' }];
  aiOutput = { reply: 'Merhaba, evet.', missingInfo: ['  ürün adedi  ', '', 'x'.repeat(300), 'a', 'b', 'c', 'd', 'e'] };
  const rich = await post({ ...suggestion(), mode: 'reply', intent: '', history });
  assert.equal(rich.status, 200); const richBody = await rich.json(); assert.equal(richBody.missingInfo[0], 'ürün adedi'); assert.equal(richBody.missingInfo.length, 6); assert(richBody.missingInfo.every(v => v.length <= 120));
  const prompt = JSON.parse(inputs.at(-1).messages[0].content);
  assert.equal(prompt.history.length, 2); assert.equal(prompt.history[1].from, 'müşteri'); assert.equal(prompt.focus[0].from, 'müşteri'); assert(prompt.today);
  assert(prompt.knowledge.rules.includes('Numune kabul')); assert.deepEqual(prompt.catalog.services.map(s => s.ad), ['Mikrobiyolojik Analiz (Challenge Test)']);
  assert.equal(prompt.catalog.services[0].sure, '28 gün'); assert(!inputs.at(-1).messages[0].content.includes('999')); assert(!inputs.at(-1).messages[0].content.includes('EUR'));
  failCatalog = true; assert.equal((await post({ ...suggestion(), history })).status, 200); const bare = JSON.parse(inputs.at(-1).messages[0].content); assert.equal(bare.knowledge, undefined); assert.deepEqual(bare.catalog.services, []); failCatalog = false;
  assert.equal((await post({ ...suggestion(), history: [{ ...history[0], text: 'a'.repeat(1601) }] })).status, 400);
  assert.equal((await post({ ...suggestion(), history: Array.from({ length: 41 }, (_, i) => ({ ...history[0], id: `X${i}` })) })).status, 400);
  assert.equal(rules.relevantCatalog('merhaba bilgi almak istiyorum', [{ ID: 1, Ad: 'Bilgi Analizi' }], []).services.length, 0);
  // Warm but corporate: at most two polite emoji, none in complaints/apologies.
  assert(rules.WHATSAPP_SYSTEM.includes('en fazla 2 emoji') && rules.WHATSAPP_SYSTEM.includes('özür içeren yanıtlarda emoji kullanma'));
  assert.deepEqual(rules.relevantCatalog('ağır metal', [{ ID: 2, Ad: 'Ağır Metal Analizi' }], [{ ID: 3, Ad: 'Stabilite Paketi' }]).services.map(s => s.ad), ['Ağır Metal Analizi']);
  assert.deepEqual(core.unanswered([{ id: 'a', direction: 'incoming' }, { id: 'b', direction: 'outgoing' }, { id: 'c', direction: 'incoming' }, { id: 'd', direction: 'incoming' }]), ['c', 'd']);
  assert.deepEqual(core.unanswered([{ id: 'a', direction: 'outgoing' }]), []);
  const longHistory = core.historyFor(Array.from({ length: 50 }, (_, i) => ({ id: `m${i}`, direction: 'incoming', timestamp: '', text: 'x'.repeat(2000) })), new Set(['m49']));
  assert.equal(longHistory.at(-1).id, 'm48'); assert(longHistory.every(m => m.text.length <= 1500)); assert(longHistory.reduce((n, m) => n + m.text.length, 0) <= 12000);
  failStore = true; const failure = await post(capture()); assert.equal(failure.status, 500); assert(!(await failure.text()).includes('secret'));
  assert.equal(core.chatKey('A', 'false_905000000000@c.us_X'), '905000000000@c.us');
  assert.equal(core.sameChat({ name: 'Same', key: '1' }, { name: 'Same', key: '2' }), false);
  assert.throws(() => core.checkedMessages(ctx().messages, new Set()));
  assert.equal(core.checkedMessages(ctx().messages, new Set([ctx().messages[0].id])).length, 1);
  await extensionRouting();
  console.log('PASS WhatsApp assistant: auth, permission, same-origin, consent, input limits, safe AI failure/concurrency, idempotent capture/conflicts, no invented email, WhatsApp source, isolated bridge routing. Synthetic data only.');
})().catch(error => { console.error(error); process.exitCode = 1; });
