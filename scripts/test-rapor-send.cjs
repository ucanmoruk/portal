/* eslint-disable @typescript-eslint/no-require-imports */
// No network, database writes, or customer emails: exercise the real mail handler with fakes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
async function run({ missing = false, accepted = ['a@example.com'], rejected = [], logFailure = false } = {}) {
  const calls = { sent: 0, merged: 0, signed: 0, logs: [] };
  const imports = {
    'next-auth': { getServerSession: async () => ({ user: { name: 'Test' } }) },
    '@/lib/auth': { authOptions: {} }, '@/lib/db': { cosmoPool: Promise.resolve({}) },
    '@/lib/raporViewData': { loadRaporViewData: async id => missing && id === 2 ? null : { onay: { durum: 'Onaylandı' }, header: { RaporNo: 'TEST' } } },
    '@/lib/chromiumPdf': { renderUrlToPdf: async () => Buffer.from('pdf') },
    '@/lib/raporPdfSign': { pdfImzaYapilandirildi: () => true, signPdfBuffer: async pdf => { assert.equal(pdf.toString(), 'merged'); calls.signed++; return pdf; } },
    '@/lib/raporEkMerge': { maybeMergeEk: async () => { calls.merged++; return Buffer.from('merged'); } },
    '@/lib/raporPdfBaseUrl': { getRaporPdfBaseUrl: () => 'http://test' },
    '@/lib/settings': { getAllSettings: async () => ({ MAIL_HOST: 'smtp.test', MAIL_USER: 'test', MAIL_PASS: 'test' }) },
    '@/lib/raporFormatLanguage': { baseReportFormat: x => x, isEnglishReportFormat: () => false },
    '@/lib/laboratuvarMailTemplate': { laboratoryMailBrand: () => ({}), renderLaboratoryMail: () => 'html' },
    '@/lib/raporMailLog': {
      createRaporMailLogEntries: async (_, items) => items.map((x, i) => ({ ...x, logId: String(i) })),
      updateRaporMailLog: async (_, ids, status) => { calls.logs.push({ ids, status }); if (logFailure && status === 'Başarılı') throw new Error('log unavailable'); },
    },
    nodemailer: { createTransport: () => ({ sendMail: async () => { calls.sent++; return { accepted, rejected, messageId: 'test-message' }; } }) },
  };
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/rapor-takip/mail-gonder/route.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText,
    { module: mod, exports: mod.exports, require: name => imports[name] || require(name), Buffer, Response, process, console: { error() {} } });
  const response = await mod.exports.POST(new Request('http://test', { method: 'POST', body: JSON.stringify({ items: [{ nkrId: 1, raporFormati: 'Genel' }, { nkrId: 2, raporFormati: 'Genel' }], to: ['a@example.com'] }) }));
  return { calls, response, json: await response.json() };
}
(async () => {
  let result = await run(); assert.equal(result.response.status, 200); assert.equal(result.calls.merged, 2); assert.equal(result.calls.signed, 2); assert.equal(result.calls.sent, 1);
  result = await run({ missing: true }); assert.equal(result.response.status, 500); assert.equal(result.calls.sent, 0); assert.match(result.json.error, /tümü hazırlanamadığı/);
  result = await run({ accepted: [] }); assert.equal(result.response.status, 502); assert.equal(result.json.ok, false);
  result = await run({ rejected: ['b@example.com'] }); assert.equal(result.response.status, 502); assert.match(result.json.error, /bazı alıcılara gönderildi/);
  result = await run({ logFailure: true }); assert.equal(result.response.status, 200); assert.equal(result.calls.sent, 1);
  console.log('PASS: annex merged before signing; missing reports prevent incomplete mail; rejected recipients are reported; log failure after SMTP does not misreport delivery.');
})().catch(error => { console.error(error); process.exitCode = 1; });
