/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
let session = {}, denied = false, attachment = { ekUrl: 'https://example.test/annex.pdf' };
let payload = '%PDF-1.7 fixture', downloads = 0;
const mocks = {
  'next-auth': { getServerSession: async () => session },
  '@/lib/auth': { authOptions: {} },
  '@/lib/db': { cosmoPool: Promise.resolve({}) },
  '@/lib/numuneWorkspace': { checkNumuneWorkspace: async () => denied ? Response.json({}, { status: 403 }) : null },
  '@/lib/raporEk': { getRaporEk: async () => attachment },
  '@/lib/raporPdfUpload': {},
};
const mod = { exports: {} };
const code = ts.transpileModule(fs.readFileSync('app/api/rapor-takip/[nkrId]/ek-yukle/route.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(code, { module: mod, exports: mod.exports, require: name => mocks[name] || require(name),
  Response, Buffer, Uint8Array, AbortSignal,
  fetch: async () => { downloads++; return new Response(payload); },
});
const get = (preview = true) => mod.exports.GET({ nextUrl: new URL(`https://portal.test/api?format=GenelEn${preview ? '&preview=1' : ''}`) }, { params: Promise.resolve({ nkrId: '42121' }) });
(async () => {
  session = null; assert.equal((await get()).status, 401); assert.equal(downloads, 0);
  session = {}; denied = true; assert.equal((await get()).status, 403); assert.equal(downloads, 0);
  denied = false;
  const metadata = await get(false); assert.equal((await metadata.json()).ek.ekUrl, attachment.ekUrl); assert.equal(downloads, 0);
  const preview = await get(); assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('content-type'), 'application/pdf');
  assert.ok(preview.headers.get('content-disposition').startsWith('inline;'));
  assert.equal(preview.headers.get('cache-control'), 'private, no-store');
  assert.equal(await preview.text(), payload);
  attachment = null; assert.equal((await get()).status, 404);
  attachment = { ekUrl: 'https://example.test/annex.pdf' }; payload = '<html>FTP error</html>';
  assert.equal((await get()).status, 502);
  console.log('PASS: annex preview requires session/workspace access, preserves metadata API, serves inline PDF without caching, rejects missing or invalid PDFs.');
})().catch(error => { console.error(error); process.exitCode = 1; });
