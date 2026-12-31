/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
function load(file, mocks = {}) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  vm.runInNewContext(code, { module: mod, exports: mod.exports, Buffer, process, Response, URL, console,
    require: name => name in mocks ? mocks[name] : require(name) });
  return mod.exports;
}
const locale = load('lib/quoteLocale.ts');
const packages = load('lib/teklifPackage.ts');
const header = { TeklifNo: 260999, DisTeklifKodu: 'UGAM-26-TEST', RevNo: 0, Tarih: '13.12.2026',
  Notlar: 'Customer-specific note preserved', TeklifVeren: 'Test Person', KdvOran: 20, GenelIskonto: 10,
  MusteriAd: 'International Customer Ltd.', MusteriAdres: 'Test address', MusteriEmail: 'test@example.test', MusteriYetkili: 'Test Contact' };
const rows = [
  { HizmetAdi: 'Mikrobiyolojik analiz', HizmetAdiEn: 'Microbiological analysis', Adet: 2, Fiyat: 1200, ParaBirimi: 'EUR', Iskonto: 10, Metot: 'TR METHOD', MetotEn: 'ISO TEST', Akreditasyon: 'Var' },
  { HizmetAdi: 'Koruyucu etkinlik testi', HizmetAdiEn: 'Preservative efficacy test', Adet: 1, Fiyat: 300, ParaBirimi: 'EUR', Iskonto: 0, Metot: 'ISO 11930', Akreditasyon: 'Yok' },
];
const original = JSON.stringify(rows);
const Document = load('app/teklif-print/[id]/TeklifPrintDocument.tsx', {
  '@/lib/teklifPackage': packages, '@/lib/quoteLocale': locale,
  'next/font/google': { JetBrains_Mono: () => ({ variable: 'test-mono' }) },
  '@/app/fonts/reportFonts': { ttInterphases: { variable: 'test-body' } },
}).default;
const render = language => renderToStaticMarkup(React.createElement(Document, { header, satirlar: rows, language }));
const tr = render('tr'), en = render('en');
function totals(html) {
  return Array.from(html.matchAll(/<span class="totals-label">([^<]+)<\/span><span class="totals-value">([^<]+)<\/span>/g),
    ([, label, value]) => [label, value]);
}
assert.deepEqual(totals(tr), [
  ['Toplam:', '2.460,00 EUR'], ['İskonto (%10):', '246,00 EUR'], ['Ara Toplam:', '2.214,00 EUR'],
  ['KDV (%20):', '442,80 EUR'], ['Genel Toplam:', '2.656,80 EUR'],
]);
assert.deepEqual(totals(en).slice(0, 3), [
  ['Total:', '2,460.00 EUR'], ['Discount (10%):', '246.00 EUR'], ['Subtotal:', '2,214.00 EUR'],
]);
const noDiscount = renderToStaticMarkup(React.createElement(Document, {
  header: { ...header, GenelIskonto: 0 }, satirlar: [rows[1]], language: 'tr',
}));
assert.deepEqual(totals(noDiscount), [
  ['Toplam:', '300,00 EUR'], ['KDV (%20):', '60,00 EUR'], ['Genel Toplam:', '360,00 EUR'],
]);
assert.equal(locale.quoteVatRate(0), 0);
assert.equal(locale.quoteVatRate('0'), 0);
assert.equal(locale.quoteVatRate(undefined), 20);
const zeroVat = renderToStaticMarkup(React.createElement(Document, { header: { ...header, KdvOran: 0 }, satirlar: rows, language: 'en' }));
assert.ok(zeroVat.includes('VAT (0%)') && zeroVat.includes('2,214.00'));
assert.ok(tr.includes('FİYAT TEKLİFİ') && tr.includes('Mikrobiyolojik analiz') && tr.includes('2.656,80'));
for (const text of ['PRICE QUOTATION', 'Microbiological analysis', 'Preservative efficacy test', 'ISO TEST', 'Grand Total:', '2,656.80', 'This quotation is valid for 30 days.', 'USD 10.00 plus VAT', 'APPROVED BY', 'Issue Date:', 'Page: 1 / 1']) assert.ok(en.includes(text), text);
for (const text of ['FİYAT TEKLİFİ', 'Ara Toplam:', 'Mikrobiyolojik analiz', 'KDV', 'Kaşe / İmza']) assert.ok(!en.includes(text), text);
assert.ok(en.includes('Customer-specific note preserved'));
assert.equal(JSON.stringify(rows), original, 'Localization must never mutate stored service/pricing data');
assert.equal(locale.localizeQuoteRows([{ ...rows[0], HizmetAdiEn: '' }], 'en')[0].HizmetAdi, rows[0].HizmetAdi);
const grouped = rows.map(row => ({ ...row, PaketGrup: 'g', PaketAdi: 'Custom package' }));
const groupEn = renderToStaticMarkup(React.createElement(Document, { header, satirlar: grouped, language: 'en' }));
assert.ok(groupEn.includes('Included parameters:') && groupEn.includes('2 pcs') && !groupEn.includes('adet'));
assert.ok(groupEn.includes('2,656.80'));

let sent;
const queries = [];
const pool = { request() { return { input() { return this; }, async query(sql) {
  queries.push(sql);
  return { recordset: sql.includes('FROM TeklifBaslik t') ? [{ ...header, ID: 123 }] : sql.includes('FROM TeklifKalem') ? rows : [] };
} }; } };
const mocks = {
  'next-auth': { getServerSession: async () => ({ user: { name: 'Test' } }) },
  '@/lib/auth': { authOptions: {} }, '@/lib/db': { cosmoPool: Promise.resolve(pool) },
  '@/lib/teklifPackage': packages, '@/lib/quoteLocale': locale,
  '@/lib/teklifPackageSchema': { ensureTeklifPackageSchema: async () => {} },
  '@/lib/settings': { getAllSettings: async () => ({ MAIL_HOST: 'smtp.example.test', MAIL_USER: 'test', MAIL_PASS: 'fixture', SIRKET_ADI: 'Test Lab' }) },
  '@/lib/teklifApprovalToken': { createTeklifApprovalToken: () => 'fixture-token', verifyTeklifApprovalToken: token => token === 'fixture-token' },
  nodemailer: { createTransport: () => ({ sendMail: async mail => { sent = mail; return { messageId: 'test', accepted: ['test@example.test'] }; } }) },
};
(async () => {
  const route = load('app/api/teklifler/[id]/mail/route.ts', mocks);
  process.env.NEXT_PUBLIC_BASE_URL = 'https://portal.example.test';
  const context = { params: Promise.resolve({ id: '123' }) };
  const preview = await route.GET(new Request('https://portal.example.test/api/teklifler/123/mail?lang=en&mesaj=Personal%20message'), context);
  const html = await preview.text();
  assert.equal(preview.status, 200);
  for (const text of ['lang="en"', 'PRICE QUOTATION', 'Unit Price', 'Microbiological analysis', '2,656.80', 'Accept Quotation', '&lang=en', 'Personal message']) assert.ok(html.includes(text), text);
  assert.ok(!queries.some(sql => /\b(UPDATE|INSERT|DELETE)\b/i.test(sql)), 'Preview must only read data');
  const result = await route.POST(new Request('https://portal.example.test/api/teklifler/123/mail', { method: 'POST', body: JSON.stringify({ to: ['test@example.test'], lang: 'en' }) }), context);
  assert.equal(result.status, 200);
  assert.ok(sent.subject.startsWith('Our Quotation'));
  assert.ok(sent.html.includes('PRICE QUOTATION') && sent.html.includes('2,656.80'));
  header.KdvOran = 0;
  const zeroPreview = await route.GET(new Request('https://portal.example.test/api/teklifler/123/mail?lang=en'), context);
  const zeroHtml = await zeroPreview.text();
  assert.ok(zeroHtml.includes('VAT (0%)') && zeroHtml.includes('2,214.00'));
  header.KdvOran = 20;
  const onay = load('app/api/teklifler/[id]/onay/route.ts', mocks);
  const approval = await onay.GET({ nextUrl: new URL('https://portal.example.test/api/teklifler/123/onay?token=fixture-token&lang=en') }, context);
  const approvalHtml = await approval.text();
  assert.equal(approval.status, 200);
  assert.ok(approvalHtml.includes('QUOTATION APPROVAL') && approvalHtml.includes('ACCEPT QUOTATION') && approvalHtml.includes('DECLINE / REQUEST REVISION'));
  assert.ok(!approvalHtml.includes('TEKLİF ONAYI'));
  for (const action of ['approve', 'reject']) {
    const form = new FormData(); form.set('token', 'fixture-token'); form.set('action', action);
    if (action === 'reject') form.set('aciklama', 'Please revise the scope.');
    const decision = await onay.POST({
      nextUrl: new URL('https://portal.example.test/api/teklifler/123/onay?lang=en'),
      headers: new Headers(), formData: async () => form,
    }, context);
    assert.equal(decision.status, 200);
    const decisionHtml = await decision.text();
    assert.ok(decisionHtml.includes(action === 'approve' ? 'Quotation approved' : 'Request received'));
    assert.ok(decisionHtml.includes('lang="en"'));
  }
  const invalid = await onay.GET({ nextUrl: new URL('https://portal.example.test/api/teklifler/123/onay?lang=en') }, context);
  assert.equal(invalid.status, 403);
  assert.ok((await invalid.text()).includes('This link is invalid or has expired'));
  if (process.argv.includes('--render')) {
    const dir = path.resolve('output/quote-language'); fs.mkdirSync(dir, { recursive: true });
    const fonts = ['Regular', 'Bold'].map((weight, i) => `@font-face{font-family:QuoteBody;src:url(data:font/otf;base64,${fs.readFileSync(`app/fonts/TT_Interphases_Pro_${weight}.otf`).toString('base64')});font-weight:${i ? 700 : 400}}`).join('');
    const css = `${fonts}.test-body{--font-tt-interphases:QuoteBody}.test-mono{--font-teklif-heading:QuoteBody}`;
    for (const language of ['tr', 'en']) {
      let content = `<html lang="${language}"><head><meta charset="utf-8"><style>${css}</style></head><body>${render(language)}</body></html>`;
      content = content.replaceAll('src="/unique-', 'src="'+require('node:url').pathToFileURL(path.resolve('public')).href+'/unique-');
      const file = path.join(dir, `${language}.html`); fs.writeFileSync(file, content);
      const profile = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'quote-preview-'));
      require('node:child_process').execFileSync('C:/Program Files/Google/Chrome/Application/chrome.exe', [
        '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-background-networking', '--disable-extensions', '--no-first-run', '--no-pdf-header-footer', `--user-data-dir=${profile}`,
        `--print-to-pdf=${path.join(dir, language+'.pdf')}`, require('node:url').pathToFileURL(file).href,
      ], { windowsHide: true, timeout: 60000, stdio: 'pipe' });
      const { PDFParse } = require('pdf-parse'); const p = new PDFParse({ data: new Uint8Array(fs.readFileSync(path.join(dir, language+'.pdf'))) });
      const pages = await p.getScreenshot({ scale: 1.4, imageBuffer: true, imageDataUrl: false });
      assert.equal(pages.pages.length, 1, 'Standard quotation must fit the existing one-page layout');
      for (const page of pages.pages) fs.writeFileSync(path.join(dir, `${language}-${page.pageNumber}.png`), page.data);
      await p.destroy();
    }
    fs.writeFileSync(path.join(dir, 'mail-en.html'), html);
  }
  if (process.argv.includes('--controls')) {
    const Toolbar = load('app/teklif-print/[id]/PrintToolbar.tsx').default;
    const Page = load('app/teklif-print/[id]/page.tsx', { ...mocks,
      'next/navigation': { redirect: () => { throw Error('Unexpected login redirect'); } },
      './PrintToolbar': { __esModule: true, default: Toolbar },
      './TeklifPrintDocument': { __esModule: true, default: Document },
    }).default;
    const tree = await Page({ params: Promise.resolve({ id: '123' }), searchParams: Promise.resolve({ lang: 'en' }) });
    let markup = renderToStaticMarkup(tree);
    markup = markup.replace(/src="\/([^"#]+)"/g, (_, file) => `src="data:image/png;base64,${fs.readFileSync(path.join('public', file)).toString('base64')}"`);
    const { chromium } = require('C:/Users/dazzl/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
    const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
      await page.setContent(`<html><head><meta charset="utf-8"></head><body>${markup}</body></html>`);
      const bar = await page.locator('.quote-print-root > .toolbar').boundingBox();
      assert.equal(bar.y, 0); assert.ok(bar.height <= 80, 'Language and PDF controls must share one toolbar without an extra blank row');
      assert.equal(await page.locator('nav[aria-label="Teklif dili"] a').count(), 2);
      assert.equal(await page.locator('a[aria-current="page"]').textContent(), 'EN');
      fs.mkdirSync('output/quote-language', { recursive: true });
      await page.screenshot({ path: 'output/quote-language/preview-controls.png', fullPage: true });
    } finally { await browser.close(); }
  }
  console.log('PASS: TR/EN templates, English catalogue fields, package parameters, unchanged totals/data, PDF layout, mail preview/send language, approval link and invalid link language.');
})().catch(error => { console.error(error); process.exitCode = 1; });
