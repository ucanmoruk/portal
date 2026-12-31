/* eslint-disable @typescript-eslint/no-require-imports */
// Stok kartı yollarında firma yetkisi: oturumsuz 401, olmayan kart 404, yetkisiz firma 403, yetkilide işlem.
// Veritabanına bağlanmaz; oturum, kart kaynağı ve kayıt işlevleri sahtedir.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
function compile(file, imports = {}) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { module: mod, exports: mod.exports, require: name => imports[name] || {}, console, Buffer, Response, Request, File, URL });
  return mod.exports;
}

const kartlar = { 7: 'Root', 8: 'Unique' };
const sertifikalar = { 70: 7, 80: 8, 90: 999 }; // sertifika -> kart; 90'ın kartı yok
let firmalar = null; // null: oturum yok
let islemler = [];
const isle = (ad, sonuc) => async (...girdi) => { islemler.push([ad, ...girdi]); return sonuc; };
const oturum = () => firmalar && { user: { userId: '5', name: 'Test Kişi', firmalar } };

const imports = {
  'next-auth': { getServerSession: async () => oturum() },
  '@/lib/auth': { authOptions: {} },
  '@/lib/portalYetki': { getPortalUser: async () => firmalar && { userId: '5', userName: 'Test Kişi', firmalar } },
  zod: require('zod'),
  '@/lib/kysWorkspaceAccess': { workspaceAccess: async () => ({ edit: true }) }, // menü yetkisi: test-kys-stok-yazma-yetkisi.cjs
  '@/lib/kysStockSources': compile('lib/kysStockSources.ts'),
  '@/lib/kysProduct': { normalizeKysProduct: urun => urun },
  '@/lib/kysStockGallery': { getKysStockSource: async id => kartlar[id] ?? null, validateStockPhoto() {}, addKysStockPhoto: isle('galeri', 4) },
  '@/lib/kysStore': {
    createKysStockMovement: isle('hareket', 41),
    numberValue: Number,
    addKysCertificate: isle('sertifika', 42),
    getKysCertificateFile: async id => sertifikalar[id] ? { ID: id, StokID: sertifikalar[id], DosyaAdi: 'analiz.pdf', MimeType: 'application/pdf', FileData: Buffer.from('gizli') } : null,
    getKysStockDetail: async id => kartlar[id] ? { stock: { kaynak: kartlar[id], urun: {} } } : null,
    updateKysStock: isle('kart'),
    getKysStockImage: async () => ({ GorselData: Buffer.from('gizli'), GorselMimeType: 'image/png', GorselDosyaAdi: 'a.png' }),
    updateKysStockImage: isle('gorsel'),
  },
};
imports['@/lib/kysStokErisim'] = compile('lib/kysStokErisim.ts', imports);
const yol = dosya => compile(`app/api/kys/${dosya}/route.ts`, imports);
const json = (method, govde) => () => new Request('http://localhost/x', { method, body: JSON.stringify(govde) });
const form = alanlar => () => {
  const govde = new FormData();
  for (const [ad, deger] of Object.entries(alanlar)) govde.append(ad, deger);
  return new Request('http://localhost/x', { method: 'POST', body: govde });
};
const get = () => new Request('http://localhost/x');
const pdf = new File(['%PDF-1.4'], 'analiz.pdf', { type: 'application/pdf' });
const png = new File(['png'], 'a.png', { type: 'image/png' });

const hareketler = yol('stoklar/[id]/hareketler'), sertifika = yol('stoklar/[id]/sertifikalar'), indir = yol('sertifikalar/[id]');
const kart = yol('stoklar/[id]'), gorsel = yol('stoklar/[id]/gorsel'), galeri = yol('stoklar/[id]/gorseller');

// Root: Root kartına ait kimlik, Yok: bulunmayan kimlikler, kimlik: geçersiz kimlikte 400 beklenir
const durumlar = [
  { ad: 'hareket POST', cagir: hareketler.POST, istek: json('POST', { hareketTipi: 'Çıkış', miktar: 3, kullaniciId: '1', kullaniciAd: 'Başkası' }), root: 7, yok: [999], basari: 201, kimlik: true, yazar: true },
  { ad: 'sertifika POST', cagir: sertifika.POST, istek: form({ file: pdf, hareketId: '12' }), root: 7, yok: [999], basari: 201, kimlik: true, yazar: true },
  { ad: 'sertifika GET', cagir: indir.GET, istek: get, root: 70, yok: [71, 90], basari: 200, kimlik: true },
  { ad: 'galeri POST', cagir: galeri.POST, istek: form({ file: png }), root: 7, yok: [999], basari: 201, kimlik: true, yazar: true },
  { ad: 'görsel GET', cagir: gorsel.GET, istek: get, root: 7, yok: [999], basari: 200 },
  { ad: 'görsel POST', cagir: gorsel.POST, istek: form({ file: png }), root: 7, yok: [999], basari: 200, yazar: true },
  { ad: 'kart GET', cagir: kart.GET, istek: get, root: 7, yok: [999], basari: 200 },
  { ad: 'kart PATCH', cagir: kart.PATCH, istek: json('PATCH', { ad: 'Yeni' }), root: 7, yok: [999], basari: 200, yazar: true },
];

async function gonder(durum, id, kullaniciFirmalari) {
  firmalar = kullaniciFirmalari;
  islemler = [];
  return durum.cagir(durum.istek(), { params: Promise.resolve({ id: String(id) }) });
}
async function reddedilir(durum, id, kullaniciFirmalari, kod) {
  const yanit = await gonder(durum, id, kullaniciFirmalari);
  const baslik = `${durum.ad} id=${id} firmalar=${kullaniciFirmalari}`;
  assert.equal(yanit.status, kod, baslik);
  assert.equal(islemler.length, 0, `${baslik}: kayıt yazılmamalı`);
  const metin = await yanit.text();
  assert.ok(JSON.parse(metin).error && !metin.includes('gizli'), `${baslik}: yalnızca hata dönmeli`);
}

/** Gerçek sorgunun kart kimliğini seçtiğini doğrular; seçmezse her indirme 404 olurdu. */
async function sertifikaSorgusu() {
  const satir = { ID: 70, StokID: 7, DosyaAdi: 'analiz.pdf', MimeType: 'application/pdf', FileData: Buffer.from('gizli') };
  const pool = { request: () => ({ input() { return this; }, async query(sql) {
    const secim = /SELECT ([\w, ]+) FROM KysStokSertifika WHERE ID = @ID/.exec(sql);
    return { rowsAffected: [0], recordset: secim ? [Object.fromEntries(secim[1].split(',').map(k => [k.trim(), satir[k.trim()]]))] : [] };
  } }) };
  const store = compile('lib/kysStore.ts', {
    '@/lib/db': { cosmoPool: Promise.resolve(pool) },
    '@/lib/mysqlCompat': { hasMysqlConfig: () => true },
    '@/lib/kysRequestNumbers': { ensureKysRequestNumbers: async () => {} },
    '@/lib/faturaSchema': { ensureFaturaTrackingSchema: async () => {} },
  });
  assert.equal((await store.getKysCertificateFile(70)).StokID, 7);
}

(async () => {
  for (const durum of durumlar) {
    await reddedilir(durum, durum.root, null, 401);
    await reddedilir(durum, durum.root, ['Unique'], 403);
    await reddedilir(durum, durum.root, [], 403);
    for (const id of durum.yok) await reddedilir(durum, id, ['Unique', 'Root'], 404);
    if (durum.kimlik) for (const id of ['abc', '0', '-7', '7.5']) await reddedilir(durum, id, ['Unique', 'Root'], 400);
    const yanit = await gonder(durum, durum.root, ['Root']);
    assert.equal(yanit.status, durum.basari, `${durum.ad}: yetkili kullanıcı`);
    assert.equal(islemler.length, durum.yazar ? 1 : 0, `${durum.ad}: işlem sayısı`);
  }

  // Yetkili kayıtta kart ve kullanıcı doğru; gövdeden gelen kullanıcı bilgisi yok sayılır.
  const hareket = await gonder(durumlar[0], 7, ['Root']);
  assert.equal((await hareket.json()).id, 41);
  const [, stokId, girdi] = islemler[0];
  assert.equal(stokId, 7);
  assert.deepEqual({ ...girdi }, { hareketTipi: 'Çıkış', miktar: 3, kullaniciId: '5', kullaniciAd: 'Test Kişi' });

  const yukleme = await gonder(durumlar[1], 7, ['Root']);
  assert.equal((await yukleme.json()).id, 42);
  const { fileData, ...bilgi } = islemler[0][1];
  assert.deepEqual(bilgi, { stokId: 7, hareketId: 12, dosyaAdi: 'analiz.pdf', mimeType: 'application/pdf', yukleyenId: '5', yukleyenAd: 'Test Kişi' });
  assert.equal(fileData.toString(), '%PDF-1.4');

  const dosya = await gonder(durumlar[2], 70, ['Root']);
  assert.equal(await dosya.text(), 'gizli');
  assert.equal(dosya.headers.get('content-type'), 'application/pdf');

  await sertifikaSorgusu();
  console.log(`PASS: ${durumlar.length} stok kartı yolunda 401/403/404, geçersiz kimlik, yetkili kayıt ve sertifika sorgusu.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
