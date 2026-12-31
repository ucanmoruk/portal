/* eslint-disable @typescript-eslint/no-require-imports */
// "Ürün Ekle AI": etiket düzenleme, eşleştirme, görsel mesajı, arka plan temizleme ve stok kaydı. Veritabanına ve AI servisine bağlanmaz.
const assert = require("node:assert/strict"), path = require("node:path");
require("./register-local-ts.cjs");
const sahte = (ad, exports) => { const dosya = path.resolve(ad); require.cache[dosya] = { id: dosya, filename: dosya, loaded: true, exports }; };

// ── Sahte veritabanı: işlem geri alınırsa durum eski hâline döner ──
let durum, calisan, hareketHatasi = false;
const sifirla = () => { durum = { kartlar: [
  { ID: 1, Kod: "695975-902T", Birim: "Adet", Kaynak: "Spektrotek", StokMiktari: 3, Barkod: "8692787045309" },
  { ID: 2, Kod: "UN-1", Birim: "Adet", Kaynak: "Unique", StokMiktari: 1, Barkod: "8691302183281" },
], hareketler: [] }; };
const tx = {
  begin: async () => { calisan = structuredClone(durum); }, commit: async () => { durum = calisan; }, rollback: async () => { calisan = null; },
  request() { const p = {}; return { input(k, v) { p[k] = v; return this; }, async query(sql) {
    if (/FROM KysStokHareket/.test(sql)) return { recordset: calisan.hareketler.filter(h => h.kullaniciId === p.Kisi && h.aciklama.endsWith(p.Ref.slice(1))).map(h => ({ StokID: h.stokId, Miktar: h.miktar })) };
    if (/WHERE Barkod/.test(sql)) return { recordset: calisan.kartlar.filter(k => k.Barkod === p.Barkod) };
    assert.match(sql, /FOR UPDATE/);
    return { recordset: calisan.kartlar.filter(k => p.ID ? k.ID === p.ID : k.Kod === p.Kod) };
  } }; },
};
sahte("lib/db.ts", { cosmoPool: Promise.resolve({ transaction: async () => tx }) });
sahte("lib/mysqlCompat.ts", { hasMysqlConfig: () => true });
sahte("lib/kysStore.ts", {
  ensureKysSchema: async () => {},
  createKysStock: async (g, y) => { assert.equal(y, tx); const ID = calisan.kartlar.length + 1; calisan.kartlar.push({ ID, Kod: g.kod, Birim: g.birim, Kaynak: g.kaynak, StokMiktari: 0, Barkod: g.barkod, girdi: g }); return ID; },
  createKysStockMovement: async (stokId, g, y) => { assert.equal(y, tx); calisan.hareketler.push({ ID: 1, stokId, ...g }); if (hareketHatasi) throw new Error("bağlantı koptu"); calisan.kartlar.find(k => k.ID === stokId).StokMiktari += g.miktar; return 1; },
});

const { etiketiDuzenle, ean13Yap, gecerliTarih, urunEsle, EtiketCiktisi } = require("../lib/urunEtiket.ts");
const { UrunKayitIstegi, UrunKayitHatasi, urunKaydet } = require("../lib/urunEtiketKayit.ts");
const { miktarOku, miktarYaz } = require("../lib/miktar.ts");
const { requestCrmOutput } = require("../lib/crmAi.ts");
const { beyazZemineAl, fotoDosyaAdi, maskeyiTemizle } = require("../lib/urunFoto/katalog.ts");

const cikti = { etiketVar: true, marka: " Agilent ", urunKodu: "695975-902T", barkod: "", urunAdi: "Agilent Poroshell 120 EC-C18 Kolon", orijinalAd: "InfinityLab Poroshell 120 EC-C18", kategori: "Kolon", birim: "", seriNo: "USCFS27869", lot: "B20099", sonKullanma: "2027-02-31", casNo: "", kisaAciklama: "", teknikBilgiler: [{ ad: "Ölçü", deger: "4.6 x 100mm" }, { ad: "", deger: "x" }], emin_olunmayan: [] };
const kisi = { userId: "9", userName: "Test", firmalar: ["Spektrotek", "Root"] };
const kart = { kaynak: "Spektrotek", kod: "YENI-1", ad: "Yeni ürün", orijinalAd: "", barkod: "", kategori: "Kolon", birim: "Kutu", casNo: "", depoYeri: "Raf 3", kisaAciklama: "", teknikBilgi: "Ölçü: 1" };
const istek = ek => UrunKayitIstegi.parse({ istekId: "abc123def456", miktar: 2, lot: "B20099", seriNo: "USCFS27869", skt: "", marka: "Agilent", ...ek });

(async () => {
  // Etiket düzenleme
  const e = etiketiDuzenle(cikti, ["695975-902T"]);
  assert.deepEqual([e.marka, e.birim, e.skt, e.barkod, e.etiketBarkodu, e.teknikBilgi], ["Agilent", "Adet", "", "", "695975-902T", "Ölçü: 4.6 x 100mm"]);
  assert.equal(etiketiDuzenle({ ...cikti, barkod: "1234567890123" }, ["8692787045309"]).barkod, "8692787045309");
  assert.equal(ean13Yap("036000291452"), "0036000291452"); // UPC-A
  assert.equal(ean13Yap("08692787045309"), "8692787045309"); // GTIN-14
  assert.equal(ean13Yap("8692787045308"), "");
  assert.equal(gecerliTarih("2027-02-28"), "2027-02-28"); assert.equal(gecerliTarih("2027-13-01"), "");

  // Miktar: Türkçe binlik yazım ve ondalık
  for (const [yazi, sayi] of [["1", 1], ["2,5", 2.5], ["2.5", 2.5], ["1.000", 1000], ["12.500,25", 12500.25], ["0.125", 0.125], ["1000", 1000], ["0", 0]]) assert.equal(miktarOku(yazi), sayi, yazi);
  for (const yazi of ["", "abc", "-1", "1.0000,5", "1,2,3", "1.00.000"]) assert.ok(Number.isNaN(miktarOku(yazi)), yazi);
  assert.equal(miktarOku(miktarYaz(1234.5)), 1234.5);

  // Eşleştirme
  const urunler = [["695975-902T", "Kolon", "1"], ["S.037.11.100", "Kap", "2"], ["AS-SP-0700.833", "PM box", "3"], ["12", "Kısa", "4"], ["GBC-9", "GBC 95-9903-00 Kit", "5"]].map(([kod, ad, barkod]) => ({ kod, ad, barkod }));
  const esle = (kod, barkod = "") => urunEsle(urunler, { kod, barkod }).map(m => [m.urun.kod, m.kesin]);
  assert.deepEqual(esle("695975 902t"), [["695975-902T", true]]);
  assert.deepEqual(esle("037.11.100"), [["S.037.11.100", false]]);
  assert.deepEqual(esle("0700.833"), [["AS-SP-0700.833", false]]);
  assert.deepEqual(esle("95-9903-00"), [["GBC-9", false]]);
  assert.deepEqual(esle("XYZ-000", "3"), [["AS-SP-0700.833", true]]);
  assert.deepEqual(esle("120"), []); assert.deepEqual(esle(""), []); assert.deepEqual(esle("99912"), []);

  // Görsel iki sağlayıcıya da doğru biçimde gider; metin mesajları değişmez
  const yanit = JSON.stringify(cikti), data = Buffer.from("foto");
  for (const provider of ["anthropic", "openai"]) {
    const sonuc = await requestCrmOutput({ provider, apiKey: "x", model: "m" }, "sistem", [{ role: "user", content: "oku", images: [{ mimeType: "image/jpeg", data }] }, { role: "user", content: "düz" }], EtiketCiktisi, async (_, o) => {
      const govde = JSON.parse(o.body), [ilk, ikinci] = provider === "anthropic" ? govde.messages : govde.input.slice(1);
      if (provider === "anthropic") assert.deepEqual(ilk.content[0], { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "Zm90bw==" } });
      else assert.equal(ilk.content[0].image_url, "data:image/jpeg;base64,Zm90bw==");
      assert.equal(ilk.content[1].text, "oku"); assert.equal(ikinci.content, "düz");
      return Response.json(provider === "anthropic" ? { content: [{ type: "text", text: yanit }] } : { output_text: yanit });
    });
    assert.equal(sonuc.urunKodu, "695975-902T");
  }

  // Mevcut ürüne giriş; bağlantı kopup yinelenen istek stoğu ikinci kez artırmaz
  sifirla();
  assert.deepEqual(await urunKaydet(istek({ stokId: 1 }), kisi), { id: 1, kod: "695975-902T", yeni: false, stokMiktari: 5, birim: "Adet" });
  assert.equal((await urunKaydet(istek({ stokId: 1 }), kisi)).stokMiktari, 5);
  assert.equal(durum.hareketler.length, 1);
  assert.equal(durum.hareketler[0].aciklama, "Etiketten ekleme (AI) · Seri No: USCFS27869 · ref abc123def456");
  assert.equal(durum.hareketler[0].lot, "B20099");
  // Aynı okutma başka miktar, başka kart ya da yeni kartla yinelenirse yazılmaz
  await assert.rejects(urunKaydet(istek({ stokId: 1, miktar: 3 }), kisi), /2 miktarla zaten kaydedildi/);
  await assert.rejects(urunKaydet(istek({ kart }), kisi), /zaten kaydedildi/);
  assert.equal(durum.hareketler.length, 1); assert.equal(durum.kartlar[0].StokMiktari, 5);
  sifirla();
  // Yetki, çakışma ve doğrulama
  await assert.rejects(urunKaydet(istek({ stokId: 2 }), kisi), /yetkiniz yok/);
  await assert.rejects(urunKaydet(istek({ stokId: 99 }), kisi), /bulunamadı/);
  await assert.rejects(urunKaydet(istek({ kart: { ...kart, kod: "695975-902T" } }), kisi), h => h instanceof UrunKayitHatasi && h.kayitli);
  await assert.rejects(urunKaydet(istek({ kart: { ...kart, kod: "UN-1" } }), kisi), h => /ürün listesi dışındaki/.test(h.message) && !h.kayitli);
  await assert.rejects(urunKaydet(istek({ kart: { ...kart, barkod: "8692787045309" } }), kisi), h => /barkod başka/.test(h.message) && h.kayitli);
  await assert.rejects(urunKaydet(istek({ kart: { ...kart, kaynak: "Root" } }), { ...kisi, firmalar: ["Spektrotek"] }), /yetkiniz yok/);
  for (const ek of [{}, { stokId: 1, kart }, { stokId: 1, miktar: 0 }, { stokId: 1, miktar: -1 }, { stokId: 1, skt: "2027-02-31" }, { kart: { ...kart, kod: " " } }, { kart: { ...kart, barkod: "123" } }, { kart: { ...kart, kaynak: "Unique" } }])
    assert.throws(() => istek(ek));
  assert.equal(durum.kartlar.length, 2);
  // Yeni kart: miktarlı, miktarsız ve hareket yazılamazsa kart da açılmaz
  assert.deepEqual(await urunKaydet(istek({ kart }), kisi), { id: 3, kod: "YENI-1", yeni: true, stokMiktari: 2, birim: "Kutu" });
  assert.deepEqual(await urunKaydet(istek({ kart }), kisi), { id: 3, kod: "YENI-1", yeni: true, stokMiktari: 2, birim: "Kutu" });
  assert.equal(durum.kartlar[2].girdi.urun.urunAciklamasi, "Ölçü: 1"); assert.equal(durum.kartlar[2].girdi.urun.webSecili, false);
  assert.match(durum.hareketler.at(-1).aciklama, /^İlk stok kaydı · /);
  await urunKaydet(istek({ istekId: "ikinci1234567", miktar: 0, kart: { ...kart, kod: "YENI-2" } }), kisi);
  assert.equal(durum.hareketler.length, 1);
  hareketHatasi = true;
  await assert.rejects(urunKaydet(istek({ istekId: "ucuncu1234567", kart: { ...kart, kod: "YENI-3" } }), kisi), /koptu/);
  assert.equal(durum.kartlar.length, 4);

  // Fotoğraf: desenli zeminde kırmızı ürün ayrılır, ortası delik kalır; zemin beyaz olur
  const W = 300, H = 220, foto = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot(x - 150, y - 110), urun = d < 60 && d > 25, dalga = 12 * Math.sin(x / 5 + y / 9);
    foto.set(urun ? [180, 30 + dalga, 40, 255] : [190 + dalga, 150 + dalga, 95 + dalga, 255], (y * W + x) * 4);
  }
  const { rgba, kutu } = beyazZemineAl(foto, W, H), renk = (x, y) => [...rgba.slice((y * W + x) * 4, (y * W + x) * 4 + 3)];
  assert.deepEqual(renk(20, 20), [255, 255, 255]); assert.deepEqual(renk(150, 110), [255, 255, 255]);
  assert.deepEqual(renk(150, 68), [...foto.slice((68 * W + 150) * 4, (68 * W + 150) * 4 + 3)]); // ürün pikseli değişmez
  assert.ok(Math.abs(kutu.x - 91) <= 4 && Math.abs(kutu.w - 119) <= 8, JSON.stringify(kutu));
  assert.equal(beyazZemineAl(new Uint8ClampedArray(W * H * 4).fill(255), W, H), null); // boş beyaz kare
  assert.deepEqual([...maskeyiTemizle(Uint8Array.from([1, 0, 0, 0]), 2, 2)], [1, 0, 0, 0]);
  assert.deepEqual([fotoDosyaAdi("695975-902T"), fotoDosyaAdi("S.037/11 x", 2), fotoDosyaAdi("../..")], ["695975-902T.jpg", "S.037-11-x-3.jpg", "urun.jpg"]);
  console.log("PASS: etiket düzenleme, EAN/UPC, eşleştirme, görsel mesajı, tekrar koruması, yetki, geri alma, yeni kart ve arka plan temizleme.");
})().catch(hata => { console.error(hata); process.exitCode = 1; });
