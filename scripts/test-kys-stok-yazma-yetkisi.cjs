/* eslint-disable @typescript-eslint/no-require-imports */
// Stok kartına yazan uçlar: düzenleme yetkisi, firma, gövde doğrulama ve hata metni.
// Yetki yardımcısı ve kayıt işlevleri gerçektir; yalnızca oturum ve veritabanı havuzu sahtedir. Veritabanına bağlanmaz.
const assert = require("node:assert/strict"), path = require("node:path");
require("./register-local-ts.cjs");
const root = path.resolve(__dirname, "..");
const sahte = (dosya, exports) => { const n = dosya.startsWith("lib/") ? path.join(root, dosya) : require.resolve(dosya); require.cache[n] = { id: n, filename: n, loaded: true, exports }; };

// ── Sahte oturum ve veritabanı ──
const MENU = { hareket: "laboratuvar.kys.stok-hareketleri", stok: "laboratuvar.kys.stok-listesi", urun: "laboratuvar.kys.urun-listesi" };
const UNIQUE = 7, ROOT = 8, SPEKTROTEK = 9;
let oturum = null, yetkiler = {}, yazilan = [], miktarlar = {}, dbHatasi = null, semaHazir = false;

async function sorgu(sql, p) {
  const sonuc = (rows = []) => ({ recordset: rows, rowsAffected: [1] });
  if (/FROM PortalYetki/.test(sql)) return sonuc(Object.entries(yetkiler).map(([MenuKey, Yetki]) => ({ MenuKey, Yetki })));
  if (!semaHazir) return sonuc();
  if (/^\s*(INSERT|UPDATE|DELETE)/.test(sql)) {
    if (dbHatasi) throw dbHatasi;
    yazilan.push({ sql, p: { ...p } });
    if (/StokMiktari = StokMiktari \+ @Delta/.test(sql)) miktarlar[p.ID] += p.Delta;
    return sonuc(/OUTPUT INSERTED\.ID/.test(sql) ? [{ ID: 501 }] : []);
  }
  const Kaynak = { [UNIQUE]: "Unique", [ROOT]: "Root", [SPEKTROTEK]: "Spektrotek" }[p.ID];
  if (/FROM KysStokKart/.test(sql)) return sonuc(Kaynak && !/Barkod = @Barkod/.test(sql) ? [{ ID: p.ID, Kaynak, Kod: "SF1", Ad: "Petri", Birim: "Adet", StokMiktari: miktarlar[p.ID] }] : []);
  if (/COUNT\(\*\) AS Total/.test(sql)) return sonuc([{ Total: 0, LastOrder: null }]);
  if (/SELECT ID FROM KysStokHareket WHERE ID = @HareketID/.test(sql)) return sonuc(p.HareketID === 12 ? [{ ID: 12 }] : []);
  return sonuc();
}
const istekNesnesi = () => { const p = {}; return { input(k, v) { p[k] = v; return this; }, query: sql => sorgu(sql, p) }; };
const havuz = { request: istekNesnesi, transaction: async () => ({ request: istekNesnesi, begin: async () => {}, commit: async () => {}, rollback: async () => {} }) };
sahte("lib/db.ts", { __esModule: true, default: Promise.resolve(havuz), cosmoPool: Promise.resolve(havuz), rootPool: Promise.resolve(havuz) });
sahte("lib/mysqlCompat.ts", { hasMysqlConfig: () => true });
sahte("lib/auth.ts", { authOptions: {} });
sahte("next-auth", { getServerSession: async () => oturum });

const yol = ad => require(`@/app/api/kys/stoklar/[id]/${ad}route.ts`);
const json = (method, govde) => () => new Request("http://localhost/x", { method, body: typeof govde === "string" ? govde : JSON.stringify(govde) });
const form = alanlar => () => { const f = new FormData(); for (const [k, v] of Object.entries(alanlar)) f.append(k, v); return new Request("http://localhost/x", { method: "POST", body: f }); };
const png = new File([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])], "a.png", { type: "image/png" });

// "Stok Ekle / Düş" ve stok detay ekranlarının gönderdiği gövde
const hareket = { hareketTipi: "Giriş", miktar: "2,5", birim: "Adet", marka: "Merck", lot: "L-1", skt: "2027-05-01", stokGirisTarihi: "2026-12-31", kaynakBirimId: null, hedefBirimId: 3, aciklama: "" };
const kart = { kaynak: "Unique", kod: "SF1", ad: "Petri", name: "", barkod: "B1", malzemeTuru: "Sarf", casNo: "", ambalaj: "", saklamaKosullari: "", kritikLimit: "0", birim: "Adet", stokDurumu: "Aktif", ozellik: "" };

const uclar = [
  { ad: "hareketler POST", cagir: yol("hareketler/").POST, istek: () => json("POST", hareket), menu: () => MENU.hareket, basari: 201 },
  { ad: "kart PATCH", cagir: yol("").PATCH, istek: id => json("PATCH", { ...kart, kaynak: undefined, barkod: id === UNIQUE ? "B1" : "" }), basari: 200 },
  { ad: "gorsel POST", cagir: yol("gorsel/").POST, istek: () => form({ file: png }), basari: 200 },
  { ad: "gorseller POST", cagir: yol("gorseller/").POST, istek: () => form({ file: png }), basari: 201 },
  { ad: "gorseller PATCH", cagir: yol("gorseller/[photoId]/").PATCH, istek: () => json("PATCH", { sira: 2 }), basari: 200 },
  { ad: "sertifikalar POST", cagir: yol("sertifikalar/").POST, istek: () => form({ file: new File(["%PDF-1.4"], "a.pdf", { type: "application/pdf" }), hareketId: "12" }), basari: 201 },
].map(u => ({ menu: id => id === UNIQUE ? MENU.stok : MENU.urun, ...u }));
const [HAREKET, KART] = uclar;

const TUM = ["Unique", "Root", "Spektrotek"];
async function gonder(uc, id, kisi, istek = uc.istek(id)) {
  oturum = kisi && { user: { userId: kisi.userId ?? "5", name: "Ayşe Test", firmalar: kisi.firmalar ?? TUM } };
  yetkiler = kisi?.yetkiler ?? {}; yazilan = []; miktarlar = { [UNIQUE]: 10, [ROOT]: 10, [SPEKTROTEK]: 10 };
  const yanit = await uc.cagir(istek(), { params: Promise.resolve({ id: String(id), photoId: "4" }) });
  return { kod: yanit.status, govde: await yanit.json() };
}
async function reddedilir(kod, uc, id, kisi, istek) {
  const y = await gonder(uc, id, kisi, istek), baslik = `${uc.ad} #${id} ${JSON.stringify(kisi)}`;
  assert.equal(y.kod, kod, `${baslik} → ${JSON.stringify(y)}`);
  assert.ok(y.govde.error, baslik); assert.equal(yazilan.length, 0, `${baslik}: hiçbir şey yazılmamalı`);
  return y.govde.error;
}

(async () => {
  await require("@/lib/kysStore").ensureKysSchema(); semaHazir = true;

  // ── Yetki: her uç, her firma ──
  for (const uc of uclar) for (const id of [UNIQUE, ROOT, SPEKTROTEK]) {
    const menu = uc.menu(id), firma = { [UNIQUE]: "Unique", [ROOT]: "Root", [SPEKTROTEK]: "Spektrotek" }[id];
    const digerleri = Object.fromEntries(Object.values(MENU).filter(m => m !== menu).map(m => [m, "edit"]));
    await reddedilir(401, uc, id, null);
    await reddedilir(403, uc, id, { yetkiler: {} });
    await reddedilir(403, uc, id, { yetkiler: { [menu]: "view" } });
    await reddedilir(403, uc, id, { yetkiler: digerleri });
    await reddedilir(403, uc, id, { yetkiler: { [menu]: "edit" }, firmalar: TUM.filter(f => f !== firma) });
    for (const kisi of [{ yetkiler: { [menu]: "edit" }, firmalar: [firma] }, { userId: "2" }]) {
      const y = await gonder(uc, id, kisi);
      assert.equal(y.kod, uc.basari, `${uc.ad} #${id} yetkili → ${JSON.stringify(y)}`); assert.ok(yazilan.length > 0, `${uc.ad} yetkili kayıt yazmalı`);
    }
  }
  const herkes = { yetkiler: Object.fromEntries(Object.values(MENU).map(m => [m, "edit"])) };
  for (const uc of uclar) {
    await reddedilir(404, uc, 999, herkes);
    for (const id of ["abc", "0", "-7", "7.5"]) await reddedilir(400, uc, id, herkes);
  }

  // ── Yetkili kullanıcı eskisi gibi hareket girer ──
  const gir = govde => gonder(HAREKET, UNIQUE, herkes, json("POST", govde));
  const satir = () => yazilan.find(y => /INSERT INTO KysStokHareket/.test(y.sql)).p;
  assert.deepEqual(await gir({ ...hareket, stokId: 99, kullaniciId: "1", kullaniciAd: "Başkası" }), { kod: 201, govde: { id: 501 } });
  assert.deepEqual(satir(), { StokID: UNIQUE, HareketTipi: "Giriş", Miktar: 2.5, Birim: "Adet", Marka: "Merck", Lot: "L-1", SKT: "2027-05-01", StokGirisTarihi: "2026-12-31", KaynakBirimID: null, HedefBirimID: 3, Aciklama: null, KullaniciID: "5", KullaniciAd: "Ayşe Test" });
  assert.equal(miktarlar[UNIQUE], 12.5);
  await gir({ ...hareket, hareketTipi: "Çıkış", miktar: 4, skt: "", stokGirisTarihi: "" }); assert.equal(miktarlar[UNIQUE], 6); assert.equal(satir().SKT, null);
  await gir({ ...hareket, hareketTipi: "Aktarma", kaynakBirimId: 2 }); assert.equal(miktarlar[UNIQUE], 10);
  assert.deepEqual(yazilan.filter(y => /KysStokBirimMiktar/.test(y.sql)).map(y => [y.p.BirimID, y.p.Miktar]), [[2, -2.5], [3, 2.5]]);
  for (const [yazi, sayi] of [["1.250,5", 1250.5], ["0.5", 0.5], [" 3 ", 3], ["1.250", 1.25]]) { await gir({ ...hareket, miktar: yazi }); assert.equal(satir().Miktar, sayi, yazi); }

  // ── Bozuk gövde yazılmaz ──
  for (const [bozuk, mesaj] of [
    [{ miktar: "0" }, /Miktar/], [{ miktar: "-3" }, /Miktar/], [{ miktar: "abc" }, /Miktar/], [{ miktar: "" }, /Miktar/], [{ miktar: null }, /Miktar/], [{ miktar: [5] }, /Miktar/], [{ miktar: 0.00001 }, /Miktar/], [{ miktar: "1e20" }, /Miktar/], [{ miktar: "9".repeat(41) }, /Miktar/],
    [{ hareketTipi: "Sayım" }, /Hareket tipi/], [{ hareketTipi: undefined }, /Hareket tipi/], [{ birim: "x".repeat(41) }, /Birim/], [{ lot: { a: 1 } }, /Lot/], [{ marka: "x".repeat(161) }, /Marka/],
    [{ skt: "2027-02-30" }, /Son kullanma/], [{ stokGirisTarihi: "dün" }, /Giriş tarihi/], [{ kaynakBirimId: "3" }, /Kaynak birim/], [{ hedefBirimId: -1 }, /Hedef birim/], [{ aciklama: "x".repeat(5001) }, /Açıklama/],
  ]) assert.match(await reddedilir(400, HAREKET, UNIQUE, herkes, json("POST", { ...hareket, ...bozuk })), mesaj, JSON.stringify(bozuk).slice(0, 80));
  for (const uc of [HAREKET, KART, uclar[4]]) for (const govde of ["{bozuk", "null", "[]", "5"]) await reddedilir(400, uc, UNIQUE, herkes, json("POST", govde));

  // ── Stok kartı düzenlemesi ekrandaki bütün alanları kaydeder ──
  const dolu = { kaynak: "Unique", kod: "SF2", ad: "Petri kabı", name: "Petri dish", barkod: "B2", malzemeTuru: "Sarf", casNo: "50-00-0", ambalaj: "Kutu", saklamaKosullari: "2-8 °C", kritikLimit: "1,5", birim: "Paket", stokDurumu: "Pasif", ozellik: "x".repeat(20000) };
  assert.equal((await gonder(KART, UNIQUE, herkes, json("PATCH", { ...dolu, stokMiktari: 999 }))).kod, 200);
  const { UrunBilgileri, ...kaydedilen } = yazilan[0].p;
  assert.equal(yazilan.length, 1); assert.ok(JSON.parse(UrunBilgileri));
  assert.deepEqual(kaydedilen, { ID: UNIQUE, Barkod: "B2", Kaynak: "Unique", MalzemeTuru: "Sarf", Kod: "SF2", Ad: "Petri kabı", Name: "Petri dish", CasNo: "50-00-0", Ozellik: dolu.ozellik, Ambalaj: "Kutu", SaklamaKosullari: "2-8 °C", KritikLimit: 1.5, StokDurumu: "Pasif", Birim: "Paket" });

  // ── Kartı başka firmaya taşımak hedefte de yetki ister ──
  const tasi = kaynak => json("PATCH", { ...kart, kaynak, barkod: "" });
  await reddedilir(403, KART, UNIQUE, { yetkiler: { [MENU.stok]: "edit" } }, tasi("Root"));
  await reddedilir(403, KART, UNIQUE, { ...herkes, firmalar: ["Unique"] }, tasi("Root"));
  assert.equal((await gonder(KART, UNIQUE, herkes, tasi("Root"))).kod, 200);
  assert.match(await reddedilir(400, KART, UNIQUE, herkes, tasi("Bilinmeyen")), /stok kaynağı/);

  // ── Kullanıcının düzeltebileceği hatalar görünür kalır ──
  assert.match(await reddedilir(400, KART, UNIQUE, herkes, json("PATCH", { ...kart, ad: " " })), /Kod ve ad/);
  assert.match(await reddedilir(400, KART, ROOT, herkes, json("PATCH", { ...kart, kaynak: "Root", barkod: "123" })), /EAN-13/);
  assert.match(await reddedilir(400, uclar[2], UNIQUE, herkes, form({ file: new File(["<svg/>"], "a.png", { type: "image/png" }) })), /JPG, PNG/);
  assert.match(await reddedilir(400, uclar[5], UNIQUE, herkes, form({ file: new File(["%PDF"], "a.pdf", { type: "application/pdf" }), hareketId: "13" })), /marka \/ lot/);

  // ── Veritabanı hata metni istemciye gitmez, günlüğe yazılır ──
  const gunluk = []; const eskiGunluk = console.error; console.error = (...a) => gunluk.push(a);
  try {
    dbHatasi = Object.assign(new Error("Table 'gizli_db.KysStokKart' doesn't exist"), { errno: 1146 });
    for (const uc of uclar) { const hata = await reddedilir(500, uc, UNIQUE, herkes); assert.ok(!/gizli_db|KysStok|exist/.test(hata), `${uc.ad}: ${hata}`); }
    assert.equal(gunluk.length, uclar.length); assert.ok(gunluk.every(g => g[1] === dbHatasi));
    dbHatasi = Object.assign(new Error("Duplicate entry 'SF1' for key 'UX_KysStokKart_Kod'"), { errno: 1062 });
    assert.equal(await reddedilir(409, KART, UNIQUE, herkes), "Bu kod başka bir stok kartında kullanılıyor.");
  } finally { console.error = eskiGunluk; dbHatasi = null; }

  assert.ok(!Object.keys(require.cache).some(k => /node_modules[\\/](mysql2|mssql)[\\/]/.test(k)), "gerçek veritabanı sürücüsü yüklenmemeli");
  console.log(`PASS: ${uclar.length} yazma ucu × 3 firma için 401/403/yetkili kayıt, hareket sonuçları, gövde doğrulama, firma taşıma ve gizli hata metni.`);
})().catch(e => { console.error(e); process.exitCode = 1; });
