// Run the real component's hooks and event handlers against an isolated API.
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript'), assert = require('node:assert/strict');
const React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
function compile(file, mocks = {}) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', 'fetch', 'window', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', code)(name => mocks[name] || require(name), mod, mod.exports, fakeFetch, fakeWindow, () => 0, () => {}, () => 0, () => {});
  return mod.exports;
}
const message = { id: 12, tur: 'Mesaj', baslik: 'Numune dosyaları', icerik: 'Belgeleri kontrol edebilir misiniz?', olusturanId: 'sender', olusturanAd: 'Gönderen', aliciId: 'recipient', aliciAd: 'Alıcı', createdAt: '2026-12-13T10:00:00Z', okundu: true, ekler: [{ id: 'fixture-file', name: 'analiz-sonuclari.pdf', size: 1024 }] };
const thread = { id: 12, participants: [{ id: 'sender', ad: 'Gönderen' }, { id: 'recipient', ad: 'Alıcı' }], messages: [message] };
let archived = false, query = 'sekme=gorev', states = [], refs = [], effects = [], pending = [], stateCursor = 0, refCursor = 0, effectCursor = 0;
const fixture = () => ({ duyurular: [], mesajlar: archived ? [] : [thread], arsivMesajlar: archived ? [thread] : [], gorevler: [] });
async function fakeFetch(url, options = {}) {
  if (url === '/api/kullanicilar') return { ok: true, json: async () => ({ data: [{ ID: 'sender', Ad: 'Gönderen' }] }) };
  if (options.method === 'PATCH') { if (JSON.parse(options.body).islem === 'mesaj-tamamla') archived = true; return { ok: true, json: async () => ({ ok: true }) }; }
  if (options.method === 'POST') return { ok: true, json: async () => ({ ok: true }) };
  return { ok: true, json: async () => structuredClone(fixture()) };
}
const fakeWindow = { history: { replaceState(_state, _unused, url) { query = url.replace(/^\?/, ''); } }, matchMedia: () => ({ matches: false }) };
const hooks = { ...React,
  useState(initial) { const i = stateCursor++; if (!(i in states)) {
    let value = typeof initial === 'function' ? initial() : initial;
    if (value && typeof value === 'object' && 'gorevler' in value) value = fixture();
    if (value === true) value = false; // initial loading is complete
    if (value instanceof Set) value = new Set([12]);
    states[i] = value;
  } return [states[i], next => { states[i] = typeof next === 'function' ? next(states[i]) : next; }]; },
  useRef(initial) { const i = refCursor++; return refs[i] ||= { current: initial }; },
  useCallback: callback => callback, useMemo: callback => callback(),
  useEffect(callback, deps) { const i = effectCursor++, before = effects[i]; if (!before || deps.some((value, index) => value !== before[index])) pending.push(callback); effects[i] = deps; },
};
const Client = compile(process.argv.includes('--staged') ? 'output/kys-message-fixes/stage/IletisimClient.txt' : 'app/(dashboard)/laboratuvar/kys/iletisim/IletisimClient.tsx', {
  react: hooks, 'next/navigation': { useSearchParams: () => new URLSearchParams(query) },
  '@/lib/kysMessageReply': compile('lib/kysMessageReply.ts'), '@/lib/kysTaskPlanning': compile('lib/kysTaskPlanning.ts'),
  './LabAkisi': { __esModule: true, default: () => null },
  './iletisim.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) },
}).default;
function render() { stateCursor = refCursor = effectCursor = 0; pending = []; const tree = Client({ currentUserId: 'recipient' }); for (const effect of pending) effect(); return tree; }
function nodes(element, result = []) { if (Array.isArray(element)) element.forEach(child => nodes(child, result)); else if (element && typeof element === 'object' && element.props) { result.push(element); nodes(element.props.children, result); } return result; }
function text(element) { return typeof element === 'string' || typeof element === 'number' ? String(element) : Array.isArray(element) ? element.map(text).join('') : element?.props ? text(element.props.children) : ''; }
const selectedTab = tree => text(nodes(tree).find(node => node.type === 'button' && node.props.className === 'active'));
(async () => {
  let tree = render(); tree = render(); assert.ok(selectedTab(tree).startsWith('Görevler'));
  nodes(tree).find(node => node.type === 'button' && text(node).startsWith('Mesajlar')).props.onClick();
  tree = render(); tree = render(); assert.ok(selectedTab(tree).startsWith('Mesajlar')); assert.equal(new URLSearchParams(query).get('sekme'), 'mesaj');
  const input = nodes(tree).find(node => node.props['aria-label'] === 'Mesaj yanıtınız'); input.props.onChange({ target: { value: 'Dosyayı kontrol ettim.' } });
  tree = render(); nodes(tree).find(node => node.props['aria-label'] === 'Yanıt gönder').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  tree = render(); tree = render(); assert.ok(selectedTab(tree).startsWith('Mesajlar'), 'Reply/data refresh must not return to the task tab');
  let html = renderToStaticMarkup(tree);
  assert.ok(html.includes('analiz-sonuclari.pdf') && html.includes('/api/kys/iletisim/dosyalar/fixture-file'));
  assert.ok(html.includes('Dosya ekle') && html.includes('Tamamlandı'));
  if (process.argv.includes('--visual')) {
    const dir = path.resolve('output/kys-message-fixes'); fs.mkdirSync(dir, { recursive: true });
    const css = fs.readFileSync('app/(dashboard)/laboratuvar/kys/iletisim/iletisim.module.css', 'utf8');
    const globals = fs.readFileSync('app/globals.css', 'utf8').replace(/^@(?:import|source).*$/gm, '');
    html = `<html><head><meta charset="utf-8"><style>${globals}\n${css}\nbody{padding:8px}.shell{min-width:0}</style></head><body>${html}</body></html>`;
    const { chromium } = require('C:/Users/dazzl/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
    const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    try { for (const width of [375, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 } }); await page.setContent(html);
      const metrics = await page.locator('.thread').evaluate(element => ({ width: element.clientWidth, scroll: element.scrollWidth }));
      assert.ok(metrics.scroll <= metrics.width + 1, `Message thread overflows at ${width}px`);
      await page.screenshot({ path: path.join(dir, `messages-${width}.png`), fullPage: true }); await page.close();
    } } finally { await browser.close(); }
  }
  nodes(tree).find(node => node.type === 'button' && text(node) === 'Tamamlandı').props.onClick();
  await new Promise(resolve => setImmediate(resolve)); tree = render(); tree = render();
  assert.ok(selectedTab(tree).startsWith('Mesajlar'), 'Completing a conversation must stay in Messages');
  assert.equal(archived, true); assert.ok(!renderToStaticMarkup(tree).includes('analiz-sonuclari.pdf'));
  console.log('PASS: task deep-link → Messages → reply → refresh stays in Messages; file links/picker; completion archives without navigation; desktop/mobile layout.');
})().catch(error => { console.error(error); process.exitCode = 1; });
