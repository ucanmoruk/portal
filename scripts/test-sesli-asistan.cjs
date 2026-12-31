/* eslint-disable @typescript-eslint/no-require-imports */
// Sesli asistan: komut çözümleme, diyalog, EAN-13 okuyucu ve stok düşme kaydı. Veritabanına bağlanmaz.
const assert = require("node:assert/strict"), path = require("node:path");
require("./register-local-ts.cjs");
const root = path.resolve(__dirname, "..");
// Testler gerçek yapay zekâ hesabına istek göndermemeli.
for (const ad of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "ASISTAN_AI_MODEL"]) delete process.env[ad];

const stok = (id, kod, birim = "Adet", stokMiktari = 100, ek = {}) => ({ id, kod, ad: `${kod} ürünü`, barkod: "", birim, stokMiktari, kritikLimit: 0, ...ek });
const stoklar = [
  stok(1, "SF1"), stok(2, "SF2", "Adet", 2972), stok(13, "SF13"), stok(23, "SF23"),
  stok(101, "B1", "g"), stok(110, "B10", "g", 500, { barkod: "8692787045309" }), stok(111, "B11", "Gram", 1000), stok(112, "B12", "g"), stok(115, "B15", "g"), stok(120, "B20", "ml", 300), stok(125, "B25", "g"),
  stok(201, "MK1"), stok(301, "KÜL1"), stok(401, "A0840-2"), stok(402, "3798.317"), stok(403, "95-0017-00"), stok(404, "AS-SP-3798.304"),
  stok(501, "SF29", "Kutu", 10), stok(502, "K7", "Litre", 5), stok(503, "S1"), stok(504, "K9", "g", 2),
  stok(701, "SF15"), stok(702, "S15"), stok(703, "K15", "g"), stok(704, "MK15"),
];

(async () => {
  const { sesliKomut, kapatmaKomutuMu, barkodKomutuMu, birimCevir, adGeciyorMu, adsizSoz } = require("@/lib/sesliAsistan/komut");
  const { asistanYanitla } = require("@/lib/sesliAsistan/diyalog");

  // ── Komut çözümleme: [cümle, beklenen kod, beklenen miktar (stok biriminde), kesin mi] ──
  const tam = [
    ["SF2 3 tane aldım", "SF2", 3, true],
    ["sf 2 üç tane aldım", "SF2", 3, true],
    ["SF2'den 3 tane aldım", "SF2", 3, true],
    ["SF2,3 tane aldım", "SF2", 3, false],
    ["es ef iki üç tane aldım", "SF2", 3, null],
    ["sefe 2 5 adet kullandım", "SF2", 5, true],
    ["B10 5 gram tarttım", "B10", 5, true],
    ["B 10 5 g tarttım", "B10", 5, true],
    ["B10 1,5 gram tarttım", "B10", 1.5, true],
    ["B10 iki buçuk gram tarttım", "B10", 2.5, true],
    ["B10 500 miligram tarttım", "B10", 0.5, true],
    ["B11 yarım gram tarttım", "B11", 0.5, true],
    ["B10 sıfır virgül sıfır beş gram tarttım", "B10", 0.05, true],
    ["B20 yüz yirmi beş mililitre aldım", "B20", 125, true],
    ["K7 250 mililitre aldım", "K7", 0.25, true],
    ["em ka bir 2 tane aldım", "MK1", 2, true],
    ["kül 1 2 adet aldım", "KÜL1", 2, true],
    ["A 0840 tire 2 1 adet aldım", "A0840-2", 1, true],
    ["3798.317 2 adet aldım", "3798.317", 2, true],
    ["3 tane SF2 aldım", "SF2", 3, true],
    ["SF1 3 tane aldım", "SF1", 3, true],
    ["B105 gram tarttım", "B10", 5, false],
    ["SF13 tane aldım", "SF1", 3, false],
    ["be on iki gram tarttım", "B10", 2, false],
    ["SF2 3", "SF2", 3, false],
    ["B10 2.125 gram tarttım", "B10", 2125, false],
    ["SF2 3 tane alacağım", "SF2", 3, false],
    ["bugün SF2 3 tane aldım", "SF2", 3, true],
    ["SF2 ürünü 3 tane aldım", "SF2", 3, true],
    ["B1 sıfır virgül beş gram tarttım", "B1", 0.5, true],
    ["B 1 0 virgül 5 gram tarttım", "B1", 0.5, true],
    ["ka yedi sıfır virgül beş litre aldım", "K7", 0.5, true],
    ["B1 bir nokta beş gram tarttım", "B1", 1.5, null],
  ];
  for (const [cumle, kod, miktar, kesin] of tam) {
    const r = sesliKomut([cumle], stoklar);
    assert.equal(r.tip, "miktar", `${cumle} → ${JSON.stringify(r)}`);
    assert.equal(r.stok?.kod, kod, `${cumle} kod`);
    const c = birimCevir(r.miktar.deger, r.miktar.birim, r.stok.birim);
    assert.equal(c, miktar, `${cumle} miktar`);
    if (kesin !== null) assert.equal(r.kesin, kesin, `${cumle} kesinlik`);
  }

  for (const [cumle, kod] of [["SF13", "SF13"], ["be on iki", "B12"], ["B 12", "B12"], ["SF2 kaç tane var", "SF2"], ["SF2'den 3 tane kaldı mı", "SF2"], ["95 0017 00", "95-0017-00"], ["ka yedi", "K7"], ["SF2 bir şişe aldım", "SF2"]]) {
    const r = sesliKomut([cumle], stoklar);
    assert.deepEqual([r.tip, r.stok?.kod], ["stok", kod], `${cumle} → ${JSON.stringify(r)}`);
  }

  // Stoğu düşürmemesi gereken sözler
  for (const [cumle, tip] of [["SF2 3 tane almadım", "olumsuz"], ["SF2 düşme", "olumsuz"], ["SF2 3 tane ekledim", "giris"], ["SF2 3 tane geri koydum", "giris"], ["geri al", "geriAl"], ["son işlemi geri al", "geriAl"], ["vazgeç", "iptal"], ["iptal", "iptal"], ["evet", "evet"], ["evet doğru", "evet"], ["hayır", "hayir"], ["bugün hava güzel", "bos"], ["", "bos"],
    ["K 2,5 gram tarttım", "ayrilamadi"], ["SF2.3 tane aldım", "ayrilamadi"], ["B 10,5 gram tarttım", "ayrilamadi"], ["SF99 3 tane aldım", "kodYok"]])
    assert.equal(sesliKomut([cumle], [...stoklar, stok(601, "K2"), stok(602, "K25")]).tip, tip, cumle);

  // Kod ve miktar anlaşılsa bile onaysız düşüm yapılamayacak cümleler
  for (const son of ["alamadım", "almamıştım", "alınmadı", "almıyorum", "kullanılmadı", "düşülmesin", "sarf etmedim", "çıkış yapma", "istemiyorum", "değil", "yok", "boş ver", "satın aldım", "teslim aldım", "iade aldım", "stoğa girdi", "artır", "sipariş ver", "sipariş ettim", "lazım", "mevcut", "saydım", "yanlış", "almış mıyım"]) {
    const r = sesliKomut([`SF2 3 tane ${son}`], stoklar);
    assert(!(r.tip === "miktar" && (r.kesin || r.yalin)), `"SF2 3 tane ${son}" onaysız düşmemeli: ${JSON.stringify(r)}`);
  }
  assert.equal(sesliKomut(["yanlışlıkla SF2 3 tane düştüm"], stoklar).kesin, false);

  // Birden fazla kod: tahmin yürütme
  assert.equal(sesliKomut(["SF2 3 tane SF1 2 tane aldım"], stoklar).tip, "coklu");
  // İlk aday anlaşılmazsa sonraki adaya bakılır ama onaysız düşülmez
  const aday = sesliKomut(["sefa iki üç tane aldım", "SF2 3 tane aldım"], stoklar);
  assert.deepEqual([aday.tip, aday.stok.kod, aday.kesin], ["miktar", "SF2", false]);

  assert.equal(birimCevir(3, "adet", "Kutu"), null);
  assert.equal(birimCevir(5, "g", "Adet"), null);
  assert.equal(birimCevir(2, "l", "ML"), 2000);
  assert.equal(birimCevir(5, "ul", "ml"), 0.005);
  for (const s of ["kaput", "Kaput.", "tamam kaput", "kapat", "kaputt"]) assert.equal(kapatmaKomutuMu(s), true, s);
  for (const s of ["SF2 3 tane aldım", "kapak 3 tane", "şişeyi kapattım"]) assert.equal(kapatmaKomutuMu(s), false, s);
  assert.equal(barkodKomutuMu("barkod oku"), true); assert.equal(barkodKomutuMu("SF2"), false);

  // ── Diyalog ──
  let dusulen = [], geri = [], metinler = [];
  const isler = {
    dus: async ({ metin, ...i }) => { const s = stoklar.find(x => x.id === i.stokId); if (i.miktar > s.stokMiktari) return { yetersiz: true, mevcut: s.stokMiktari }; dusulen.push(i); metinler.push(metin); return { hareketId: 900 + dusulen.length, kalan: s.stokMiktari - i.miktar, zaman: "2026-12-31 10:15:00" }; },
    geriAl: async id => { geri.push(id); return { kod: "SF2", ad: "SF2 ürünü", birim: "Adet", miktar: 3, kalan: 2972 }; },
  };
  const sor = (soz, baglam = {}, barkod) => asistanYanitla({ ifadeler: soz ? [soz] : [], barkod, baglam }, stoklar, isler);

  let y = await sor("SF2 3 tane aldım");
  assert.deepEqual(dusulen, [{ stokId: 2, miktar: 3 }]); assert.equal(y.duygu, "mutlu"); assert.equal(y.islem.kalan, 2969);
  assert.deepEqual(y.baglam, { son: { hareketId: 901, ozet: "SF2, 3\u00a0adet" } });
  y = await sor("geri al", y.baglam); assert.deepEqual(geri, [901]); assert.deepEqual(y.baglam, {});
  y = await sor("geri al", {}); assert.equal(geri.length, 1);

  // Düşümden sonra itiraz: "düşmedim" denmez, geri alma önerilir; söylenen stok sonuncu değilse sormadan geri alınmaz
  const son = { hareketId: 55, ozet: "B10, 5 gram" };
  for (const itiraz of ["hayır", "iptal et", "yanlış oldu", "SF2 3 tane geri al"]) {
    geri = []; y = await sor(itiraz, { son }); assert.equal(geri.length, 0, itiraz); assert.match(y.mesaj, /B10, 5 gram.*[Gg]eri alayım mı/); assert.deepEqual(y.baglam, { son, geriAlOnay: true });
    const vazgec = await sor("hayır", y.baglam); assert.equal(geri.length, 0); assert.deepEqual(vazgec.baglam, { son });
    await sor("evet", y.baglam); assert.deepEqual(geri, [55]);
  }
  y = await sor("iptal", { son, stokId: 2 }); assert.deepEqual(y.baglam, { son }, "iptal, geri alma hakkını silmemeli");

  dusulen = [];
  y = await sor("SF2"); assert.equal(y.baglam.stokId, 2); assert.equal(dusulen.length, 0);
  // Yalın sayı, harfi duyulmamış bir kod olabilir ("SF15" → "15"): düşmeden önce sorulur
  for (const soz of ["3", "3 aldım"]) { const o = await sor(soz, y.baglam); assert.equal(dusulen.length, 0, soz); assert.deepEqual(o.baglam.onay, { stokId: 2, miktar: 3, metin: soz }); }
  y = await sor("3 tane", y.baglam); assert.deepEqual(dusulen, [{ stokId: 2, miktar: 3 }]);

  dusulen = []; // barkod + miktar
  y = await sor("", {}, "8692787045309"); assert.equal(y.baglam.stokId, 110);
  y = await sor("5 g tarttım", y.baglam); assert.deepEqual(dusulen, [{ stokId: 110, miktar: 5 }]);
  y = await sor("", {}, "8690000000005"); assert.equal(y.duygu, "uzgun"); assert.equal(y.baglam.stokId, undefined);

  dusulen = []; // belirsiz → onay → evet / hayır
  y = await sor("B105 gram tarttım"); assert.deepEqual(y.baglam.onay, { stokId: 110, miktar: 5, metin: "B105 gram tarttım" }); assert.equal(dusulen.length, 0);
  const onayli = await sor("evet", y.baglam); assert.deepEqual(dusulen, [{ stokId: 110, miktar: 5 }]); assert.equal(onayli.baglam.onay, undefined); assert.equal(metinler.at(-1), "B105 gram tarttım", "kayda 'evet' değil asıl komut geçmeli");
  y = await sor("hayır", y.baglam); assert.equal(dusulen.length, 1); assert.equal(y.baglam.onay, undefined);
  y = await sor("hayır 7 gram", { onay: { stokId: 110, miktar: 5, metin: "x" } }); assert.deepEqual(dusulen[1], { stokId: 110, miktar: 7 });

  dusulen = []; // onay sorusuna itiraz ya da ilgisiz söz düşüm yapmamalı
  for (const soz of ["hayır 3 tane değil", "3 değil", "hayır yanlış 3 tane", "tamam ne kadar", "hayır düşme"]) { await sor(soz, { onay: { stokId: 2, miktar: 3, metin: "x" } }); assert.equal(dusulen.length, 0, soz); }
  await sor("evet düş", { onay: { stokId: 2, miktar: 3, metin: "x" } }); assert.equal(dusulen.length, 1); dusulen = [];
  for (const soz of ["bir daha", "bir de", "kaç tane var"]) { y = await sor(soz, { stokId: 2 }); assert.equal(dusulen.length, 0, soz); }
  assert.equal(y.baglam.stokId, 2);
  y = await sor("bir", { stokId: 2 }); assert.equal(dusulen.length, 0); assert.equal(y.baglam.onay.miktar, 1);
  // Seçili stok varken yedek aday başka stoğa geçirmemeli
  y = await asistanYanitla({ ifadeler: ["5 gram tarttım", "B15 gram tarttım"], baglam: { stokId: 110 } }, stoklar, isler); assert.deepEqual(dusulen, [{ stokId: 110, miktar: 5 }]);
  y = await sor("B1 gram tarttım", { stokId: 110 }); assert.equal(y.baglam.stokId, 110); dusulen = [];
  y = await sor("B11 1.250 gram tarttım"); assert.equal(dusulen.length, 0); // 1250 g stoktan fazla
  y = await sor("SF2 1.250 tane aldım"); assert.equal(dusulen.length, 0); assert.match(y.mesaj, /1250\sadet/); assert.match(y.mesaj, /virgül/);

  dusulen = []; // birim uyuşmazlığı, yetersiz stok, sıfır, bağlamsız söz
  y = await sor("SF2 5 gram tarttım"); assert.equal(dusulen.length, 0); assert.equal(y.baglam.stokId, 2);
  y = await sor("SF29 3 tane aldım"); assert.equal(dusulen.length, 0); assert.match(y.mesaj, /[Kk]aç kutu/);
  y = await sor("K9 5 gram tarttım"); assert.equal(dusulen.length, 0); assert.equal(y.duygu, "uzgun"); assert.match(y.mesaj, /2\sgram/);
  y = await sor("SF2 0 tane aldım"); assert.equal(dusulen.length, 0);
  y = await sor("evet", {}); assert.equal(dusulen.length, 0);
  y = await sor("B20 2 şişe aldım"); assert.equal(dusulen.length, 0); assert.match(y.mesaj, /mililitre/);
  y = await sor("3 tane aldım", {}); assert.equal(dusulen.length, 0); assert.match(y.mesaj, /[Hh]angi/);
  y = await sor("SF2", y.baglam); assert.deepEqual([y.baglam.onay.stokId, y.baglam.onay.miktar], [2, 3]); assert.equal(dusulen.length, 0);
  y = await sor("iptal", y.baglam); assert.deepEqual(y.baglam, {});
  console.log("PASS komut ve diyalog");

  // ── Harfi yanlış ya da eksik duyulan kodlar: gerçek kodlar önerilir, onaysız düşülmez ──
  for (const [cumle, kodlar, miktar] of [["EF15", ["SF15"]], ["e f 15", ["SF15"]], ["be fe on beş", ["SF15"]], ["F 15", ["SF15"]], ["M15", ["MK15"]], ["E15", ["B15", "S15", "K15"]], ["BF15 3 tane aldım", ["SF15"], 3], ["ef on beşten iki tane aldım", ["SF15"], 2]]) {
    const r = sesliKomut([cumle], stoklar);
    assert.deepEqual([r.tip, r.adaylar?.map(a => a.kod).sort(), r.miktar?.deger], ["yakinKod", [...kodlar].sort(), miktar], `${cumle} → ${JSON.stringify(r)}`);
  }
  for (const [cumle, kod] of [["Sinop Fatsa 15", "SF15"], ["Samsun Fatsa on beş", "SF15"], ["Bolu 15", "B15"], ["Kars on beş", "K15"], ["Boncuk Malatya Kars 15", "MK15"]]) { const r = sesliKomut([cumle], stoklar); assert.deepEqual([r.tip, r.stok?.kod], ["stok", kod], `${cumle} → ${JSON.stringify(r)}`); }
  assert.deepEqual([sesliKomut(["Sinop Fatsa 15 3 tane aldım"], stoklar)].map(r => [r.stok.kod, r.miktar.deger, r.kesin]), [["SF15", 3, true]]);
  assert.equal(sesliKomut(["15"], stoklar).tip, "yalinSayi");
  assert.equal(sesliKomut(["15", "B15"], stoklar, true).stok.kod, "B15", "adaylarda kod varsa sayı miktar sayılmamalı");
  dusulen = [];
  y = await sor("15"); assert.match(y.mesaj, /15.*harf/i); assert.deepEqual(y.baglam, {});
  y = await sor("EF15", { son }); assert.match(y.mesaj, /EF15.*SF15/); assert.equal(y.baglam.oneri, 701);
  let z = await sor("evet", y.baglam); assert.equal(z.baglam.stokId, 701);
  z = await sor("hayır", y.baglam); assert.deepEqual(z.baglam, { son }); assert.match(z.mesaj, /şehir/); assert.equal(geri.length, 1, "öneriyi reddetmek son düşümü geri aldırmamalı");
  z = await sor("3 tane", y.baglam); assert.deepEqual([z.baglam.onay.stokId, z.baglam.onay.miktar], [701, 3]);
  y = await sor("BF15 3 tane aldım"); assert.match(y.mesaj, /SF15.*3\sadet düşeyim mi/); assert.deepEqual(y.baglam.onay, { stokId: 701, miktar: 3, metin: "BF15 3 tane aldım" });
  y = await sor("E15 3 tane aldım"); assert.match(y.mesaj, /B15.*Bolu/); y = await sor("Bolu 15", y.baglam); assert.deepEqual([y.baglam.stokId, y.baglam.onay], [115, undefined], "adet, gramlı stoğa uymaz: miktar yeniden sorulur");
  assert.equal(dusulen.length, 0);

  // ── Sayının koda yapışması, çelişen adaylar ve düşüm bildirmeyen sözler: hiçbiri onaysız düşmemeli ──
  const cok = [...Array.from({ length: 99 }, (_, i) => stok(1000 + i, `SF${i + 1}`)), ...Array.from({ length: 30 }, (_, i) => stok(2000 + i, `B${i + 1}`, "g")), stok(3000, "K15", "g"), stok(3001, "MK15", "g"), stok(3002, "95-0017-00")];
  for (const [adaylar, secili] of [[["SF2'den 3-5 tane aldım"]], [["SF2 bir iki tane aldım"]], [["SF2'den bir 3 tane aldım"]], [["B yirmiden beş yüz gram aldım"]], [["SF2 3 tane aldım", "SF2 3 tane almadım"]], [["K15 5 gram tarttım", "MK15 5 gram tarttım"]], [["ne ka 15 5 gram aldım"]], [["bi 2 3 gram aldım"], true],
    [["SF2 3 tane düşünüyorum"]], [["SF2 3 tane kullanırsak"]], [["SF2 3 tane alırsam"]], [["SF2 stok düşük 3 tane"]], [["SF2 sadece 3 tane"]], [["SF2 stok 3 tane"]], [["SF2 toplam 3 tane"]]]) {
    const r = sesliKomut(adaylar, cok, Boolean(secili)); assert(!(r.tip === "miktar" && r.kesin), `onaysız düşmemeli: ${adaylar} → ${JSON.stringify(r)}`);
  }
  for (const [soz, kod, miktar] of [["SF2 3 tane aldım", "SF2", 3], ["SF22 3 tane aldım", "SF22", 3], ["SF2'den 3 tane düş", "SF2", 3], ["be yirmi üçten 5 gram tarttım", "B23", 5], ["95 0017 00 3 tane aldım", "95-0017-00", 3], ["SF2 iki bin adet aldım", "SF2", 2000], ["SF2 2 bin adet aldım", "SF2", 2000]]) { const r = sesliKomut([soz, soz], cok); assert.deepEqual([r.tip, r.stok?.kod, r.miktar?.deger, r.kesin], ["miktar", kod, miktar, true], `${soz} → ${JSON.stringify(r)}`); }
  dusulen = []; geri = [];
  y = await sor("hayır SF2 5 tane aldım", { son }); assert.equal(dusulen.length, 0, "itirazla gelen yeni komut ikinci kez düşmemeli"); assert.match(y.mesaj, /[Gg]eri alayım mı/); assert.deepEqual(y.baglam, { son, geriAlOnay: true });
  await sor("hayır 5 tane", { son, onay: { stokId: 2, miktar: 3, metin: "x" } }); assert.deepEqual(dusulen, [{ stokId: 2, miktar: 5 }], "onay sorusuna düzeltme eskisi gibi çalışmalı"); dusulen = [];

  // ── İsim ──
  for (const ad of ["Boncuk", "boncuk.", "Boncuğum", "Ponçuk", "bonjuk", "hey Boncuk bak"]) assert.equal(adGeciyorMu(ad), true, ad);
  for (const ad of ["bonus", "bir konuk var", "SF2 3 tane aldım", ""]) assert.equal(adGeciyorMu(ad), false, ad);
  for (const [soz, kalan] of [["Boncuk", ""], ["Hey Boncuk uyan", ""], ["Boncuk, SF2 3 tane aldım", "SF2 3 tane aldım"], ["günaydın Boncuk", "günaydın"], ["şunu bir ver Boncuk SF2", "SF2"], ["SF2 3 tane", "SF2 3 tane"]]) assert.equal(adsizSoz(soz), kalan, soz);
  assert.deepEqual([sesliKomut(["Boncuk SF2 3 tane aldım"], stoklar)].map(r => [r.stok.kod, r.kesin]), [["SF2", true]]);
  console.log("PASS yakın kod ve isim");

  // ── Sohbet: yalnızca bekleyen iş yokken; stok işlevleri sohbetten çağrılamaz ──
  const sohbetler = []; const sohbetli = { ...isler, sohbet: async m => { sohbetler.push(m); return { mesaj: "İyiyim, sen?", duygu: "mutlu" }; } };
  const konus = (soz, baglam = {}, sohbetSuruyor = false) => asistanYanitla({ ifadeler: [soz], baglam, sohbetSuruyor }, stoklar, sohbetli);
  dusulen = [];
  for (const soz of ["nasılsın", "bugün hava çok güzel", "Boncuk bana bir fıkra anlat", "hoş geldin", "bugün 3 tane kahve içtim", "ben de iyiyim teşekkür ederim", "iyi akşamlar", "çok yoruldum bugün", "adın ne senin", "kaç yaşındasın"]) { y = await konus(soz, { son }); assert.equal(y.sohbet, true, `${soz} → ${y.mesaj}`); assert.deepEqual(y.baglam, { son }, "sohbet geri alma hakkını silmemeli"); }
  for (const soz of ["evet", "hayır", "iyi değilim", "boş ver", "tamam"]) { const n = sohbetler.length; y = await konus(soz, {}, true); assert.equal(sohbetler.length, n + 1, soz); }
  let n = sohbetler.length;
  for (const [soz, baglam] of [["nasılsın", { stokId: 2 }], ["nasılsın", { onay: { stokId: 2, miktar: 3, metin: "x" } }], ["hayır", { geriAlOnay: true, son }], ["SF2 3 tane aldım", {}], ["hayır", { son }], ["SF2 kaç tane var", {}], ["3 tane aldım", {}], ["SF2 3 tane ekledim", {}], ["", {}]]) { await konus(soz, baglam); assert.equal(sohbetler.length, n, `sohbete gitmemeli: ${soz}`); }
  const { sohbetYaniti, sozuDenetle } = require("@/lib/sesliAsistan/sohbet");
  for (const soz of ["Tamam, 3 tane düştüm.", "SF2 kaydettim!", "Stoktan düşüldü.", "Hemen geri aldım.", "Hallettim, stoğu güncelledim.", "SF2'den 3 adet çıkardım.", "Stoğu azalttım.", "3 adet eksilttim.", "Çıkışını yaptım.", "Stok çıkışı yapıldı.", "İşlem tamam, 3 adet aldın."]) assert.match(sozuDenetle(soz), /dokunmadım/, soz);
  assert.equal(sozuDenetle("**İyiyim** Oğuzhan! 😊"), "İyiyim Oğuzhan!");
  assert.ok(sozuDenetle("Uzun bir cümle. ".repeat(60)).length <= 300);
  const cagri = []; const yapay = async (url, i) => { cagri.push([url, JSON.parse(i.body)]); return new Response(JSON.stringify({ output_text: JSON.stringify({ yanit: "İyiyim Ayşe, sen nasılsın?", duygu: "mutlu" }) })); };
  /** Yalnızca adı verilen sağlayıcıların anahtarı varmış gibi davranır. */
  const anahtarlar = (...adlar) => env => { if (!adlar.includes(env.CRM_AI_PROVIDER)) throw new Error("anahtar yok"); return { provider: env.CRM_AI_PROVIDER, apiKey: `gizli-${env.CRM_AI_PROVIDER}`, model: "ortak-model" }; };
  const yalnizOpenAI = anahtarlar("openai");
  assert.deepEqual(await sohbetYaniti({ metin: "nasılsın", ad: "Ayşe", gecmis: [{ rol: "robot", metin: "Merhaba Ayşe!" }], kullaniciId: "k1" }, { config: yalnizOpenAI, fetcher: yapay }), { mesaj: "İyiyim Ayşe, sen nasılsın?", duygu: "mutlu" });
  assert.match(JSON.stringify(cagri[0][1]), /Merhaba Ayşe!/);
  for (const bozuk of [{ config: () => { throw new Error("anahtar yok"); }, fetcher: yapay }, { config: yalnizOpenAI, fetcher: async () => { throw new Error("ağ"); } }]) { const c = await sohbetYaniti({ metin: "nasılsın", ad: "Ayşe", gecmis: [], kullaniciId: "k2" }, bozuk); assert.match(c.mesaj, /Sen nasılsın\?$/, "yapay zekâ yoksa hazır yanıt verilmeli"); }
  const once = cagri.length; for (let i = 0; i < 80; i++) await sohbetYaniti({ metin: "selam", ad: "", gecmis: [], kullaniciId: "k3" }, { config: yalnizOpenAI, fetcher: yapay });
  assert.equal(cagri.length - once, 60, "saatlik sohbet sınırı");
  let red = 0; const krediYok = async () => { red++; return new Response(JSON.stringify({ error: { code: "credit_balance_exhausted" } }), { status: 429 }); };
  for (let i = 0; i < 3; i++) assert.match((await sohbetYaniti({ metin: "nasılsın", ad: "", gecmis: [], kullaniciId: "k4" }, { config: yalnizOpenAI, fetcher: krediYok })).mesaj, /Sen nasılsın\?$/);
  assert.equal(red, 1, "kredi hatasından sonra her sözde yeniden denenmemeli");
  // Önce Claude; o yanıt vermezse OpenAI; hata veren sağlayıcı bir süre denenmez
  const saatOnce = Date.now; try {
    Date.now = () => saatOnce() + 3_600_000 * 2;
    const giden = []; let claude = () => ({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify({ yanit: "Claude'dan selam.", duygu: "mutlu" }) }] }), claudeDurum = 200;
    const ag = async (url, i) => { const kim = url.includes("anthropic") ? "claude" : "openai"; giden.push({ kim, govde: JSON.parse(i.body), basliklar: i.headers }); return kim === "claude" ? new Response(JSON.stringify(claude()), { status: claudeDurum }) : new Response(JSON.stringify({ output_text: JSON.stringify({ yanit: "OpenAI'dan selam.", duygu: "mutlu" }) })); };
    const ikisi = { config: anahtarlar("anthropic", "openai"), fetcher: ag }, sor = async k => (await sohbetYaniti({ metin: "selam", ad: "", gecmis: [], kullaniciId: k }, ikisi)).mesaj;
    const hata = console.error; console.error = () => {}; try {
      assert.equal(await sor("y1"), "Claude'dan selam."); assert.deepEqual(giden.map(g => g.kim), ["claude"], "Claude yanıt verdiyse söz OpenAI'a gitmemeli");
      const { govde, basliklar } = giden[0]; assert.equal(govde.model, "claude-opus-5-6"); assert.equal(basliklar["x-api-key"], "gizli-anthropic"); assert.equal(govde.output_config.effort, "low"); assert.equal(govde.output_config.format.type, "json_schema"); assert.equal(govde.fallbacks, "default"); assert.match(basliklar["anthropic-beta"], /server-side-fallback/);
      for (const olmaz of ["temperature", "thinking", "tool_choice", "store"]) assert(!(olmaz in govde), olmaz);
      for (const neden of ["refusal", "schema_enforcement_failed", "max_tokens"]) { const asil = claude; claude = () => ({ ...asil(), stop_reason: neden }); assert.equal(await sor("y1"), "OpenAI'dan selam.", neden); claude = asil; }
      assert.equal(giden.at(-1).govde.store, false, "söz OpenAI'da saklanmamalı"); assert.equal(giden.at(-1).govde.model, "gpt-4.1-mini");
      claudeDurum = 401; giden.length = 0; assert.equal(await sor("y1"), "OpenAI'dan selam."); await sor("y1"); assert.deepEqual(giden.map(g => g.kim), ["claude", "openai", "openai"], "geçersiz anahtar her sözde denenmemeli");
      claudeDurum = 200; Date.now = () => saatOnce() + 3_600_000 * 2 + 6 * 60_000;
      // Takılan sağlayıcı: ötekine süre kalır, sonraki sözde hiç beklenmez; anahtar günlüğe yazılmaz
      const { yapayZekayaSor } = require("@/lib/sesliAsistan/yapayZeka"), { z } = require("zod"), sema = z.object({ yanit: z.string(), duygu: z.string() }); let kim = []; const gunluk = []; console.error = (...a) => gunluk.push(a.join(" "));
      const takilan = async (url, i) => { kim.push(url.includes("anthropic") ? "claude" : "openai"); if (url.includes("anthropic")) return new Promise((_, red) => i.signal.addEventListener("abort", () => red(i.signal.reason))); return ag(url, i); };
      const takili = () => yapayZekayaSor({ kullaniciId: "y2", kurallar: "k", icerik: "i", sema, sureMs: 500 }, { config: anahtarlar("anthropic", "openai"), fetcher: takilan }); const ayakta = setInterval(() => {}, 100); /* süre sayaçları tek başına Node'u açık tutmaz */ let t0 = performance.now(); assert.equal((await takili()).yanit, "OpenAI'dan selam."); assert(performance.now() - t0 < 480); assert.deepEqual(kim, ["claude", "openai"]); kim = []; await takili(); assert.deepEqual(kim, ["openai"], "takılan sağlayıcı hemen yeniden denenmemeli"); clearInterval(ayakta);
      Date.now = () => saatOnce() + 3_600_000 * 2 + 8 * 60_000; await yapayZekayaSor({ kullaniciId: "y2", kurallar: "k", icerik: "i", sema, sureMs: 500 }, { config: anahtarlar("anthropic"), fetcher: async (_, i) => { throw new TypeError(`"${i.headers["x-api-key"]}" is an invalid header value`); } }); assert.doesNotMatch(gunluk.join("\n"), /gizli-/, "anahtar günlüğe yazılmamalı"); console.error = () => {}; assert.equal(await sor("y1"), "Claude'dan selam.", "mola bitince yeniden denenmeli");
      process.env.ASISTAN_AI_MODEL = "claude-sonnet-5-6"; await sor("y1"); assert.equal(giden.at(-1).govde.model, "claude-sonnet-5-6"); await sohbetYaniti({ metin: "selam", ad: "", gecmis: [], kullaniciId: "y1" }, { config: yalnizOpenAI, fetcher: ag }); assert.equal(giden.at(-1).govde.model, "gpt-4.1-mini", "Claude modeli OpenAI'a gönderilmemeli"); delete process.env.ASISTAN_AI_MODEL;
    } finally { console.error = hata; }
  } finally { Date.now = saatOnce; }
  const { hazirSoz } = require("@/lib/sesliAsistan/hazirSohbet");
  for (const [soz, beklenen] of [["Nasılsın", /Sen nasılsın/], ["iyiyim sen nasılsın", /Sen nasılsın/], ["iyiyim teşekkür ederim", /Rica|Ne demek/], ["çok iyiyim", /./], ["iyiyim", /sevindim Ayşe|sevindim, Ayşe|Ne güzel/], ["pek iyi değilim", /Üzüldüm|Geçmiş/], ["bugün çok yoruldum", /mola|soluklan/], ["bana bir fıkra anlat", /\?/], ["saat kaç", /Saat \d\d:\d\d/], ["bugün günlerden ne", /Bugün \d/], ["günaydın", /Günaydın, Ayşe/], ["senin adın ne", /Boncuk/], ["buzdolabı mavi", /fıkra|bilmece/], ["mutlu yıllar", /Mutlu yıllar, Ayşe/], ["sen robot musun", /[Rr]obot/], ["kahve içelim mi", /kahve|elektrik/i], ["zar at", /[1-6]/], ["yazı tura at", /Yazı|Tura/], ["çok sıkıldım", /anlatayım mı|sorayım mı/]]) assert.match(hazirSoz(soz, "Ayşe").mesaj, beklenen, soz);
  // Fıkra yinelenmez, "bir tane daha" sürdürür; bilmece yanıtını bekler
  let gecmis = []; const gorulen = new Set(); const konusma = soz => { const h = hazirSoz(soz, "Ayşe", gecmis.slice(-8)); gecmis.push({ rol: "kisi", metin: soz }, { rol: "robot", metin: h.mesaj }); return h.mesaj; };
  for (const soz of ["fıkra anlat", "evet", "bir tane daha", "olur"]) { const f = konusma(soz); assert.match(f, /Bir tane daha/, soz); gorulen.add(f); } assert.equal(gorulen.size, 4, "art arda aynı fıkra gelmemeli"); assert.doesNotMatch(konusma("hayır"), /Bir tane daha/);
  for (let i = 0; i < 12; i++) { gecmis = []; const soru = konusma("bilmece sor"); assert.match(soru, /\?$/); assert.match(konusma("bilmiyorum"), /Cevap/); }
  gecmis = [{ rol: "robot", metin: "Islandıkça kurutan şey nedir?" }]; assert.match(konusma("havlu"), /[Bb]ildin/);
  for (const soz of ["bir tane daha", "bir daha"]) { const n2 = sohbetler.length; await konus(soz, {}, true); assert.equal(sohbetler.length, n2 + 1, `sohbette "${soz}" stok sorusu sayılmamalı`); }
  dusulen = []; y = await konus("SF2 3 tane daha aldım", {}, true); assert.equal(dusulen.length, 1, "sohbet sürerken stok komutu çalışmalı"); dusulen = [];
  for (const soz of ["nasılsın", "neler yapabiliyorsun", "teşekkürler", "seni seviyorum", "aptal robot", "acıktım", "şarkı söyle", "dans et", "maaşın ne kadar", "evli misin", "hangi takımı tutuyorsun", "nerede yaşıyorsun", "patron nerede", "sus", "iyi geceler", "asdf", ...Array(40).fill("fıkra anlat"), ...Array(20).fill("bilmece sor")]) { const h = hazirSoz(soz, "Ayşe").mesaj; assert.equal(sozuDenetle(h), h, "hazır söz işlem yapmış gibi konuşmamalı"); }
  console.log("PASS sohbet");

  // ── KYS dokümanları: bölümleme, arama, okuma ──
  const { bolumlere, dizinle, dokumanSozu, dokumanYaniti } = require("@/lib/sesliAsistan/dokuman");
  assert.deepEqual(bolumlere(`<p>Giriş\n metni.</p><h1>4. Uygulama</h1><h2>4.1 Kayıtlar</h2><p>Kayıtlar saklanır. Süreler\naşağıdadır:</p><table><tr><td><p>Tetkik</p>\n<p>kayıtları</p></td><td><p>En\naz 5 yıl</p></td></tr></table><h2>Boş</h2><script>alert(1)</script>`), [
    { baslik: "", ust: "", cumleler: ["Giriş metni."] },
    { baslik: "4.1 Kayıtlar", ust: "4. Uygulama", cumleler: ["Kayıtlar saklanır.", "Süreler aşağıdadır:", "Tetkik kayıtları, En az 5 yıl"].map((c, i) => (i === 2 ? bolumlere("<table><tr><td><p>Tetkik</p>\n<p>kayıtları</p></td><td><p>En\naz 5 yıl</p></td></tr></table>")[0].cumleler[0] : c)) },
  ]);
  assert.match(bolumlere("<table><tr><td>Tetkik kayıtları</td><td><p>En\naz 5 yıl</p></td></tr></table>")[0].cumleler.join("|"), /^Tetkik kayıtları, En az 5 yıl$/, "tablo satırı bölünmemeli");
  assert(bolumlere(`<p>${"uzun sözcükler ".repeat(120)}</p>`)[0].cumleler.every(c => c.length <= 280), "okunamayacak uzunlukta cümle kalmamalı");
  const dok = (id, kod, baslik, html, yayinda = true) => ({ id, kod, baslik, yayinda, bolumler: bolumlere(html) });
  const dizin = dizinle([
    dok(1, "K.SOP.01", "pH Tayini", `<h1>1. Amaç ve Kapsam</h1><p>Bu talimat pH tayinini anlatır.</p><h1>3. Uygulama</h1><h2>3.1 Şampuan Numunelerinin Analizi</h2><p>Şampuan doğrudan ölçülür. 10 g numune behere tartılır. ${"Karışım iyice karıştırılır ve beklenir. ".repeat(12)}Son adımda sonuç yazılır.</p><h2>3.2 Krem Numunelerinin Analizi</h2><p>5 g krem tartılır.</p>`, false),
    dok(2, "P103", "Kayıtların Yönetimi Prosedürü", `<h1>4. Kayıtların Saklama Süreleri</h1><p>Kayıtlar düzenli tutulur.</p><p>Kalite kayıtları en az 5 yıl saklanır.</p><h1>2. Tanımlar</h1><p>Teknik Kayıt: Deney sonucunun yazıldığı belgedir.</p>`),
    dok(3, "T205-01", "Kremlerde Yoğunluk Talimatı", "<h1>4. Yoğunluk Tayini</h1><p>Yoğunluk piknometre ile ölçülür.</p>"), dok(4, "T205-02", "Cihazla Yoğunluk Talimatı", "<h1>4. Yoğunluk Tayini</h1><p>Yoğunluk piknometre ile ölçülür.</p>"),
    dok(5, "F101-01", "Dış Yazı Takip Formu", ""), dok(7, "EK203-01", "Etiket Örneği", "<h1>Örnek</h1><p>Etikette lot yazar.</p>"), dok(6, "P999", "Bakım Prosedürü", "<h1>4. Terazi Bakımı</h1><p>Terazi her gün silinir.</p>"),
  ]);
  const oku = (metin, ek = {}) => dokumanYaniti(dizin, { metin, tur: dokumanSozu(metin), ...ek });
  let d = oku("şampuanda pH nasıl ölçülür"); assert.deepEqual([d.kaynak.kod, d.kaynak.bolum, d.kaynak.yayinda], ["K.SOP.01", "3.1 Şampuan Numunelerinin Analizi", false]);
  assert.match(d.mesaj, /^K SOP 01, henüz yayında değil\. Şampuan Numunelerinin Analizi: Şampuan doğrudan ölçülür\. 10 g .*Devam edeyim mi\?$/); assert(d.mesaj.length < 420);
  let tumu = d.mesaj, adim = 0; while (d.okuma && adim++ < 10) { d = oku("devam", { okuma: d.okuma }); tumu += d.mesaj; assert.doesNotMatch(d.mesaj, /^K SOP/, "devamında başlık yinelenmemeli"); }
  assert.match(d.mesaj, /Son adımda sonuç yazılır\.$/); assert(!/krem/i.test(tumu), "bölüm bitince sonraki bölüme geçmemeli");
  assert.match(oku("kayıtlar kaç yıl saklanır").mesaj, /^P103, .*: Kalite kayıtları en az 5 yıl saklanır\.$/, "ölçü sorusu sayının geçtiği cümleden okunmalı");
  assert.match(oku("teknik kayıt nedir").mesaj, /Tanımlar: Teknik Kayıt: Deney sonucunun/);
  assert.match(oku("P 103 ne anlatıyor").mesaj, /^P103,/); assert.equal(oku("ka sop 1 şampuan").kaynak?.kod ?? "K.SOP.01", "K.SOP.01"); assert.match(oku("F101-01 formu").mesaj, /okuyabileceğim metin yok/);
  d = oku("yoğunluk nasıl ölçülür"); assert.match(d.mesaj, /^İki dokümanda geçiyor: .*Hangisi\?$/); assert.equal(d.kaynak, undefined);
  for (const [soz, kod] of [["ikincisi", 1], ["birincisi", 0], ["T205-02", "T205-02"], ["cihazı olan", "T205-02"]]) assert.equal(oku(soz, { secim: d.secim }).kaynak.kod, typeof kod === "string" ? kod : dizin.dokumanlar.find(x => x.id === d.secim.secenekler[kod]).kod, soz);
  assert.equal(oku("bugün çok yoruldum", { secim: d.secim }), null); assert.equal(oku("aşk nedir"), null); assert.match(oku("zürafa prosedürü nasıl").mesaj, /bulamadım/);
  assert.match(oku("devam", { okuma: { dokuman: 99, kok: 0, bolum: 0, cumle: 0 } }).mesaj, /yeniden sorar/); assert.match(oku("devam", { okuma: { dokuman: 1, kok: 50, bolum: 1, cumle: 900 } }).mesaj, /yeniden sorar/);
  for (const [soz, tur] of [["P105 ne diyor", "kod"], ["P105 nedir", "acik"], ["P105", "kod"], ["F150 3 tane aldım", "kod"], ["F101 formu", "acik"], ["numune nasıl saklanır", "olasi"], ["satın almayı kim onaylar", "olasi"], ["kimyasal döktüm", null], ["nasılsın", null], ["saat kaç", null], ["bir fıkra anlat", null], ["SF2 3 tane aldım", null], ["performans iyi", null]]) assert.equal(dokumanSozu(soz), tur, soz);

  // Değerler bozulmadan okunmalı: karşılaştırma işaretleri, üst simge, sözcük içi biçim
  const tekCumle = html => bolumlere(html)[0].cumleler.join(" | ");
  assert.equal(tekCumle("<table><tr><td>pH</td><td>&lt;4,5 ise ret</td><td>&gt;9 ise ret</td></tr></table>"), "pH, <4,5 ise ret, >9 ise ret"); assert.equal(tekCumle("<p>RSD &lt; 2 ve R &gt; 0,995</p>"), "RSD < 2 ve R > 0,995");
  assert.equal(tekCumle("<p>5,2×10<sup>5</sup> kob/g, 10<sup><strong>-2</strong></sup> ve 1x10<sup>6 </sup>kob</p>"), "5,2×10 üzeri 5 kob/g, 10 üzeri eksi 2 ve 1x10 üzeri 6 kob"); assert.equal(tekCumle("<p>37<sup>o</sup>C, 48<sup>0</sup>C ve <strong>N</strong>umune</p>"), "37°C, 48°C ve Numune");
  for (const kotu of ["<tr>", "<sup>", "<style>", "<table><tr><td>a"]) { const t0 = Date.now(); bolumlere(kotu.repeat(60000)); assert(Date.now() - t0 < 2000, `kapanmamış ${kotu} sunucuyu kilitlememeli`); }
  const kardes = dizinle([dok(1, "P700", "Yöntem", "<h1>Analiz Yöntemleri</h1><h2>Analiz</h2><p>Terazi açılır.</p><h2>Hesap</h2><p>Sonuç bölünür.</p><h1>Temizlik</h1><p>Cam yıkanır.</p><h2>Cihazlar</h2><p>Bezle silinir.</p>")]);
  assert.doesNotMatch(dokumanYaniti(kardes, { metin: "terazi analiz nasıl", tur: "acik" }).mesaj, /bölünür/, "kardeş bölüme taşmamalı"); assert.match(dokumanYaniti(kardes, { metin: "cam temizlik nasıl", tur: "acik" }).mesaj, /yıkanır\. Cihazlar: Bezle/, "alt bölüm okunmalı");
  const s2 = oku("yoğunluk nasıl ölçülür").secim;
  for (const [soz, kod] of [["iki", 1], ["2", 1], ["iki numara", 1], ["ikinci olan", 1], ["diğeri", 1], ["bir", 0], ["ilki", 0], ["birinci doküman", 0]]) assert.equal(oku(soz, { secim: s2 })?.kaynak?.id, s2.secenekler[kod], soz);
  assert.equal(oku("P103 kayıtlar nasıl saklanır", { secim: s2 }).kaynak.kod, "P103", "seçim beklerken söylenen kod geçerli olmalı"); assert.equal(oku("kayıtlar kaç yıl saklanır", { secim: s2 }).kaynak.kod, "P103"); assert.equal(oku("son 3 tane aldım", { secim: s2 }), null);

  const zit = dizinle([dok(1, "T700", "Atık Talimatı", "<h1>Tehlikeli Atıklar</h1><p>Atıklar bidonda toplanır.</p><h2>Tehlikesiz Atıklar</h2><p>Tehlikeli madde bulaşmamış tehlikesiz atıklar evsel atık olarak toplanır.</p><h1>Suda Çözünmeyen Ürünler</h1><p>Ürünler etanolle hazırlanır.</p><h1>Suda Çözünen Ürünler</h1><p>Ürünler suyla hazırlanır.</p>")]);
  for (const [soz, yanit] of [["tehlikeli atıklar nasıl toplanır", /: Atıklar bidonda/], ["tehlikesiz atıklar nasıl toplanır", /: Tehlikeli madde bulaşmamış/], ["suda çözünen ürünler nasıl hazırlanır", /suyla/], ["suda çözünmeyen ürünler nasıl hazırlanır", /etanolle/]]) assert.match(dokumanYaniti(zit, { metin: soz, tur: "olasi" }).mesaj, yanit, soz);

  // ── Kendi cümlesiyle yanıt: yalnızca kaynaktaki değerlerle ──
  const { dokumanCevabi, enYakinBolum } = require("@/lib/sesliAsistan/dokumanCevap"), { sayilarUyuyor } = require("@/lib/sesliAsistan/olcum");
  const metinde = "pH 6,5-7,5 olmalı. 10 g numune 50 ml suda çözülür, 5–10 litrelik kapta 37 ± 1 °C'de 24 saat bekletilir. Örnek -20 °C'de 3 ay saklanır. %95 etanol, 1/10 seyreltme. 5,2×10 üzeri 5 kob/g. En fazla iki kez, 20 µL alınır.";
  for (const uygun of ["10 gram numune tart, 50 mililitre suda çöz.", "24 saat, 37 derecede beklet.", "pH 6,5 ile 7,5 arasında olmalı.", "10 litrelik kap kullan.", "Eksi 20 derecede 3 ay saklanır.", "Yüzde 95 etanol kullan.", "%95'lik etanol.", "1/10 seyrelt.", "En fazla 2 kez al.", "20 mikrolitre al.", "Tek seferde bir numune alınır.", "Değer 5,2 çarpı 10 üzeri 5 kob/g."]) assert(sayilarUyuyor(uygun, metinde.replace("iki", "2")), uygun);
  for (const uygunsuz of ["10 mg numune tart.", "15 gram numune tart.", "50 litre suda çöz.", "24 dakika beklet.", "20 derecede saklanır.", "3 yıl saklanır.", "Eksi 37 derecede beklet.", "%90 etanol.", "10 dakika karıştır.", "Dört kez tekrarla.", "Yarım saat beklet.", "pH 6,6 olmalı.", "5 gün bekletilir."]) assert(!sayilarUyuyor(uygunsuz, metinde), uygunsuz);
  for (const [kaynak, uygun, uygunsuz] of [
    ["Örnek ‑20 °C'de saklanır.", ["Eksi 20 derecede saklanır.", "-20 °C'de sakla."], ["20 derecede saklanır."]], ["- 20 °C'de saklanır", ["eksi 20 derecede"], ["20 derecede"]], ["Örnek — 80 °C", ["eksi 80 derece"], ["80 derece"]],
    ["10 mg/L klor", ["10 mg/L klor", "10 mg/l"], ["10 mg/ml klor", "10 mg klor", "10 g/l"]], ["10 mg/kg", ["10 mg/kg"], ["10 mg/l"]], ["Limit 7 KOB/15 dakika, sonuç koloni sayısı/4 saat; 1/10 seyreltme", ["7 kob/15 dakika", "koloni sayısı/4 saat", "1/10 seyrelt"], ["7 KOB/15 saat", "7 KOB/30 dakika", "koloni sayısı/4 dakika", "1/100 seyrelt"]], ["5 mg", ["5 miligram"], ["5 ng", "5 µg"]], ["0,45 mm", ["0,45 milimetre"], ["0,45 µm"]], ["0,45 µm filtre", ["0,45 mikrometre"], ["0,45 mm"]], ["10 ppm", ["10 ppm"], ["10 ppb"]],
    ["10 dakika karıştırılır", ["10 dakika karıştır", "on dakika"], ["10 devirde karıştır", "10 kez karıştır", "Onbeş dakika", "On beş dakika"]], ["10 ml alınır", ["10'ar ml al", "10 mililitre"], ["10'ar gram tart"]], ["10⁶ kob/g, 3 gün", ["10 üzeri 6 kob/g"], ["10 üzeri 3 kob/g", "10⁵ kob/g"]], ["10 üzeri eksi 2, 2 petri", ["10⁻² seyreltme"], ["10 üzeri 2"]],
    ["pH 7, 4 °C", ["pH7"], ["pH5", "Sıfır derece", "7 derece"]], ["20 ± 2 °C", ["20 derece", "20 artı eksi 2 derece"], ["2 derecede beklet", "22 derece"]], ["5. Yıkama yapılır", ["Yıkama yap"], ["5 kez yıka"]], ["30 derece.90 dakika", ["90 dakika"], ["80 dakika"]],
    ["5 (beş) yıl saklanır", ["5 yıl", "beş yıl"], ["6 yıl"]], ["37⁰C ve 42 oC, 44 C", ["37 derece", "42 °C", "44 derece"], ["38 derece"]], ["37 (±1) °C", ["37 derece", "37 ± 1 °C"], ["1 derece"]], ["10 dak. beklenir", ["10 dakika"], ["10 saat"]], ["pH7,5", ["pH 7,5"], ["pH 7,6"]], ["İki kez, beş yıl", ["2 kez", "5 yıl"], ["2 yıl", "5 kez"]],
    ["24 saat bekletilir", ["24 saat"], ["Bir saat beklet", "Yarım saat beklet"]], ["2,5 saat; yarım litre", ["iki buçuk saat", "0,5 litre"], ["2 saat"]], ["1.250 g tartılır", ["1.250 g"], ["1250 g", "1,25 g"]], ["Ön işlem 3 gün sürer", ["Ön işlem 3 gün sürer"], ["10 gün"]],
  ]) { for (const u of uygun) assert(sayilarUyuyor(u, kaynak), `${kaynak} ⇒ ${u}`); for (const u of uygunsuz) assert(!sayilarUyuyor(u, kaynak), `${kaynak} ⇏ ${u}`); }
  { const t0 = Date.now(); for (const k of ["1 ", "- ", "1-", "bir ", "10^", "(1) ", "%1 "]) sayilarUyuyor(k.repeat(4000), k.repeat(4000)); assert(Date.now() - t0 < 3000, "sayı denetimi yavaşlamamalı"); }
  const uzunMetin = Array.from({ length: 90 }, (_, i) => `<p>Uzun bölümün ${i} numaralı cümlesi burada durur.</p>`).join("");
  const cevapDizini = dizinle([dok(1, "P103", "Kayıtların Yönetimi", "<h1>Saklama Süresi</h1><p>Kayıtlar en az 5 yıl saklanır.</p><p>Süre dolunca imha edilir.</p><h1>Yetki</h1><p>Arşive yalnızca kalite yöneticisi girer.</p>"), dok(2, "K.SOP.09", "Viskozite Tayini", `<h1>Hazırlık</h1><p>Numune 20 °C'de 30 dakika bekletilir.</p><h1>Viskozite Ölçümü</h1>${uzunMetin}`, false), dok(3, "P300", "Gizli Konu", "<h1>Maaşlar</h1><p>Bu bölüm soruyla ilgisizdir.</p>")]);
  const saatSimdi = Date.now, uyari = console.warn, hata = console.error; Date.now = () => saatSimdi() + 3_600_000 * 5; console.warn = console.error = () => {}; try {
    let giden = [], soylenen = { bulundu: true, bolum: 1, yanit: "Kayıtları en az 5 yıl saklaman gerekiyor." };
    const baglanti = { config: anahtarlar("anthropic"), fetcher: async (_, i) => { giden.push(JSON.parse(i.body)); return new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(soylenen) }] })); } };
    const bul = (metin, ek = {}) => dokumanYaniti(cevapDizini, { metin, tur: dokumanSozu(metin), ...ek }), kur = async (metin, ek) => { const y = bul(metin, ek); return y?.bulgu ? dokumanCevabi(y.bulgu, "d1", baglanti) : undefined; };
    let c = await kur("kayıtlar kaç yıl saklanır"); assert.match(c.mesaj, /^Kayıtları en az 5 yıl saklaman gerekiyor\. Kaynak: P103\. Aynen okuyayım mı\?$/); assert.deepEqual([c.kaynak.kod, c.kaynak.bolum, c.okuma.kok], ["P103", "Saklama Süresi", 0]);
    const gonderilen = giden[0].messages[0].content; assert.match(gonderilen, /en az 5 yıl/); assert.match(gonderilen, /kayıtlar kaç yıl saklanır$/); assert.doesNotMatch(gonderilen, /Maaşlar|ilgisizdir/, "ilgisiz doküman gönderilmemeli");
    assert.match(dokumanYaniti(cevapDizini, { metin: "evet", tur: "acik", okuma: c.okuma }).mesaj, /^Kayıtlar en az 5 yıl saklanır\./, "istenirse bölüm aynen okunmalı");
    for (const kotu of [{ yanit: "Kayıtları 10 yıl sakla." }, { yanit: "Kayıtları 5 ay sakla." }, { yanit: "" }, { bolum: 9 }, { bolum: 0 }, { yanit: "Kaydettim, 5 yıl saklanır." }]) { const asil = soylenen; soylenen = { ...asil, ...kotu }; assert.equal(await kur("kayıtlar kaç yıl saklanır"), "guvensiz", JSON.stringify(kotu)); soylenen = asil; }
    soylenen = { bulundu: false, bolum: 0, yanit: "" }; assert.equal(await kur("kayıtlar kaç yıl saklanır"), "yok"); const yakin = enYakinBolum(bul("kayıtlar kaç yıl saklanır").bulgu); assert.match(yakin.mesaj, /tam yanıtını bulamadım.*P103, Saklama süresi\. Okuyayım mı\?$/i); assert(yakin.okuma); assert.match(enYakinBolum(bul("viskozite tayini için numune hazırlık nasıl").bulgu).mesaj, /henüz yayında olmayan K SOP 09/, "taslak olduğu sesli söylenmeli");
    giden = []; soylenen = { bulundu: true, bolum: 1, yanit: "Numuneyi 20 derecede 30 dakika beklet" }; c = await kur("viskozite tayini için numune hazırlık nasıl"); assert.match(c.mesaj, /^Henüz yayında olmayan bir dokümana göre: .*beklet\. Kaynak: K SOP 09\./); giden = []; await kur("K.SOP.09 viskozite nasıl ölçülür"); assert.match(giden[0].messages[0].content, /\(devamı var\)/); assert.equal(c.okuma.cumle, 0, "kısa bölüm baştan okunmalı"); assert(giden[0].messages[0].content.length < 3_000, "uzun bölüm bütünüyle gönderilmemeli");
    // Kodla sorulunca yalnızca o doküman gider; yalnız kod söylenince hiçbir şey gitmez
    giden = []; soylenen = { bulundu: true, bolum: 1, yanit: "Kayıtların saklanmasını anlatıyor." }; await kur("P103 ne anlatıyor"); assert.match(giden[0].messages[0].content, /Arşive yalnızca/); assert.doesNotMatch(giden[0].messages[0].content, /Viskozite/); giden = []; assert.equal(await kur("P103"), undefined); assert.equal(giden.length, 0);
  } finally { Date.now = saatSimdi; console.warn = uyari; console.error = hata; }

  // Diyalog: soru hiçbir zaman stok düşürmez, stok işi her zaman önceliklidir
  const istekler = []; const hepsi = { ...sohbetli, dokuman: async i => { istekler.push(i); return dokumanYaniti(dizin, i); } };
  const de = (soz, baglam = {}, sohbetSuruyor = false) => asistanYanitla({ ifadeler: [soz], baglam, sohbetSuruyor }, stoklar, hepsi);
  dusulen = []; geri = [];
  y = await de("şampuanda pH nasıl ölçülür", { son }); assert.equal(y.kaynak.kod, "K.SOP.01"); assert(y.baglam.okuma && y.baglam.son, "son düşüm bilgisi korunmalı"); assert.equal(y.sohbet, undefined);
  const okuma = y.baglam.okuma; y = await de("evet", { son, okuma }); assert(y.kaynak && y.baglam.okuma.cumle > okuma.cumle);
  for (const soz of ["hayır", "vazgeç", "yeter", "tamam teşekkürler"]) { y = await de(soz, { son, okuma }); assert.match(y.mesaj, /burada bıraktım/, soz); assert.deepEqual(y.baglam, { son }, "itiraz son düşümü geri aldırmamalı"); }
  y = await de("nasıl gidiyor", { son, okuma }); assert.equal(y.sohbet, true); assert.equal(y.baglam.okuma, undefined, "sohbete geçince okuma düşmeli"); 
  y = await de("SF2 3 tane aldım", { okuma }); assert.equal(dusulen.length, 1, "okuma sürerken stok komutu çalışmalı"); assert.equal(y.baglam.okuma, undefined); dusulen = [];
  y = await de("yoğunluk nasıl ölçülür", { son }); assert.equal(y.baglam.secim.secenekler.length, 2); const secim = y.baglam.secim;
  y = await de("ikincisi", { son, secim }); assert(y.kaynak); y = await de("iptal", { son, secim }); assert.deepEqual([y.baglam, geri.length], [{ son }, 0]);
  const oncekiIstek = istekler.length;
  for (const [soz, b] of [["SF2 kaç tane var", {}], ["kaç gram", { stokId: 110 }], ["evet", { onay: { stokId: 2, miktar: 1, metin: "x" } }], ["nasıl yani", { geriAlOnay: true, son }], ["kayıtlar kaç yıl saklanır", { stokId: 2 }]]) await de(soz, b);
  assert.equal(istekler.length, oncekiIstek, "bekleyen stok işi ya da stok kodu varken dokümana bakılmamalı"); dusulen = [];
  for (const soz of ["numuneden 10 gram nasıl tartılır", "kayıtlar kaç yıl saklanır", "P103 prosedürü", "5 g krem nasıl tartılır", "talimata göre 3 tane numune alınır mı"]) { await de(soz); await de(soz, { son }, true); } assert.equal(dusulen.length, 0, "soru stok düşürmemeli");
  y = await asistanYanitla({ ifadeler: ["kayıtlar kaç yıl saklanır"], baglam: {} }, stoklar, sohbetli); assert.equal(y.kaynak, undefined);
  // "Boncuk" diye başlayan soru, okuma beklerken gelen yeni soru ve devam sözleri
  for (const soz of ["Boncuk kayıtlar kaç yıl saklanır", "Boncuk, P103 ne anlatıyor", "P103"]) { y = await de(soz, { son }); assert.equal(y.kaynak?.kod, "P103", soz); }
  for (const soz of ["Boncuk devam et", "evet devam et", "tamam devam", "devam eder misin", "devam et lütfen", "gerisini oku", "devam edelim", "aynen oku", "evet oku", "okur musun", "tabii", "peki", "lütfen", "okuyabilirsin", "oku bakalım", "okusana", "evet onu oku", "tamamını oku"]) { y = await de(soz, { son, okuma }); assert.equal(y.kaynak?.kod, "K.SOP.01", soz); } y = await de("Boncuk devam et", { son }); assert.match(y.mesaj, /başka bir şey kalmadı/); assert.deepEqual(y.baglam, { son }); y = await de("devam et", {}, true); assert.equal(y.sohbet, true, "sohbet sürerken devam sohbete aittir"); for (const soz of ["Boncuk yeter", "hayır teşekkürler", "kalsın", "istemem"]) { y = await de(soz, { son, okuma }); assert.match(y.mesaj, /burada bıraktım/, soz); }
  y = await de("P103 kayıt alma", { son, okuma }); assert.equal(y.kaynak?.kod, "P103", "alma/yapılması bırakma sayılmamalı"); y = await de("uzay gemisi kullanma nasıl yapılır", { son }); assert.equal(y.baglam.geriAlOnay, undefined, "soru az önceki düşümü geri aldırmamalı");
  y = await de("SF2 3 tane almadım", { son }); assert.match(y.mesaj, /Geri alayım mı/); assert.equal(dusulen.length, 0);
  // Doküman koduna benzeyen stok kodu
  y = await de("ek 203 01"); assert.equal(y.kaynak?.kod, "EK203-01"); y = await de("SF99 3 tane aldım"); assert.match(y.mesaj, /SF99/); assert.equal(y.kaynak, undefined);
  const benzer = [...stoklar, stok(900, "SF150"), stok(901, "P103")], dt = (soz, b = {}) => asistanYanitla({ ifadeler: [soz], baglam: b }, benzer, { ...hepsi, dus: async i => { dusulen.push({ stokId: i.stokId, miktar: i.miktar }); return { hareketId: 9, kalan: 1, zaman: "2026-12-31 10:15:00" }; } });
  y = await dt("F150 3 tane aldım"); assert.match(y.mesaj, /SF150.*düşeyim mi/); y = await dt("P103"); assert.equal(y.baglam.stokId, 901, "stok kodu önceliklidir"); y = await dt("P103 prosedürü"); assert.equal(y.kaynak.kod, "P103"); await dt("P103 2 tane aldım"); assert.deepEqual(dusulen, [{ stokId: 901, miktar: 2 }]); dusulen = [];
  console.log("PASS dokümanlar");

  // ── EAN-13 okuyucu: jsbarcode'un ürettiği çubuklar, bozulmuş görüntüler ──
  const { ean13Coz } = require("@/lib/sesliAsistan/ean13");
  const JsBarcode = require("jsbarcode");
  let tohum = 7; const rnd = () => (tohum = (tohum * 16807) % 2147483647) / 2147483647;
  function goruntu(kod, { modul = 3, aci = 0, bulanik = 0, gurultu = 0, ters = false, dikey = false, isik = 0 } = {}) {
    const hedef = {}; JsBarcode(hedef, kod, { format: "EAN13", flat: true });
    const bitler = hedef.encodings.map(e => e.data).join(""); assert.equal(bitler.length, 95);
    const w = 640, h = 360, rgba = new Uint8ClampedArray(w * h * 4), c = Math.cos(aci), s = Math.sin(aci);
    const ornek = (x, y) => { let dx = x - w / 2, dy = y - h / 2; if (dikey) [dx, dy] = [dy, -dx]; let u = (dx * c + dy * s) / modul + 47.5; const v = -dx * s + dy * c; if (ters) u = 95 - u; return Math.abs(v) < 110 && u >= 0 && u < 95 && bitler[Math.floor(u)] === "1" ? 30 : 225; };
    for (let y2 = 0; y2 < h; y2++) for (let x = 0; x < w; x++) {
      let t = 0, n = 0; for (let k = -bulanik; k <= bulanik; k += 0.5) { t += ornek(x + (dikey ? 0 : k), y2 + (dikey ? k : 0)); n++; }
      const p = (y2 * w + x) * 4, deger = t / n * (1 - isik * x / w) + (rnd() - 0.5) * gurultu; rgba[p] = rgba[p + 1] = rgba[p + 2] = deger; rgba[p + 3] = 255;
    }
    return [rgba, w, h];
  }
  for (const [ad, ayar] of Object.entries({ net: {}, kucuk: { modul: 2 }, buyuk: { modul: 5 }, egik: { aci: 0.12 }, bulanik: { bulanik: 2 }, gurultulu: { gurultu: 40, bulanik: 1 }, ters: { ters: true }, dikey: { dikey: true }, golgeli: { isik: 0.6, gurultu: 15 } }))
    for (const kod of ["8692787045309", "8698088896121", "8691302183281", "4006381333931"]) assert.equal(ean13Coz(...goruntu(kod, ayar)), kod, `${ad} ${kod}`);
  for (let i = 0; i < 40; i++) { const g = new Uint8ClampedArray(640 * 360 * 4).map(() => rnd() * 255); assert.equal(ean13Coz(g, 640, 360), null, "gürültüden barkod üretmemeli"); }
  console.log("PASS EAN-13 okuyucu");

  // ── Veritabanı katmanı: sahte havuz ──
  const db = { stok: { ID: 2, Kod: "SF2", Ad: "Petri", Birim: "Adet", StokMiktari: "10.0000", StokDurumu: "Aktif", Kaynak: "Unique" }, bakiye: [{ BirimID: 1, Miktar: "4.0000" }, { BirimID: 2, Miktar: "6.0000" }], hareket: [], commit: 0, rollback: 0 };
  const istek = () => { const p = {}; return { input(k, v) { p[k] = v; return this; }, async query(sql) {
    const set = rows => ({ recordset: rows, rowsAffected: [rows.length] });
    if (/FROM KysStokKart/.test(sql)) return set(p.StokID === db.stok.ID ? [{ ...db.stok }] : []);
    if (/FROM KysStokBirimMiktar/.test(sql)) return set(db.bakiye.map(b => ({ ...b })));
    if (/FROM KysStokHareket/.test(sql)) return set(db.hareket.filter(h => p.ID ? h.ID === p.ID : p.Ref ? h.KullaniciID === p.KullaniciID && h.Aciklama.endsWith(p.Ref.slice(1)) : h.Aciklama === p.Aciklama).map(h => ({ ...h })));
    throw new Error("Beklenmeyen SQL: " + sql);
  } }; };
  const havuz = { request: istek, transaction: async () => ({ request: istek, begin: async () => {}, commit: async () => { db.commit++; }, rollback: async () => { db.rollback++; } }) };
  const mock = (f, exports) => { const n = path.join(root, f); require.cache[n] = { id: n, filename: n, loaded: true, exports }; };
  mock("lib/db.ts", { cosmoPool: Promise.resolve(havuz) }); mock("lib/mysqlCompat.ts", { hasMysqlConfig: () => true });
  mock("lib/kysStore.ts", { ensureKysSchema: async () => {}, createKysStockMovement: async (stokId, i, tx) => {
    assert(tx, "hareket transaction içinde yazılmalı");
    const ID = db.hareket.length + 1; db.hareket.push({ ID, StokID: stokId, HareketTipi: i.hareketTipi, Miktar: i.miktar, Birim: i.birim, KaynakBirimID: i.kaynakBirimId ?? null, HedefBirimID: i.hedefBirimId ?? null, Aciklama: i.aciklama, KullaniciID: i.kullaniciId, KullaniciAd: i.kullaniciAd, CreatedAt: "2026-12-31 10:15:00" });
    db.stok.StokMiktari = String(Number(db.stok.StokMiktari) + (i.hareketTipi === "Çıkış" ? -i.miktar : i.miktar)); return ID;
  } });
  const { sesliStokDus, sesliStokGeriAl } = require("@/lib/sesliAsistan/stokIslem");
  const kisi = { userId: "7", userName: "Ayşe Test", firmalar: ["Unique"], laboratuvarBirimId: 2 };
  const ilk = await sesliStokDus({ stokId: 2, miktar: 3, metin: "SF2 3 tane aldım", istekId: "abc123abc123" }, kisi);
  assert.equal(ilk.kalan, 7); assert.equal(ilk.zaman, "2026-12-31 10:15:00");
  assert.deepEqual([db.hareket[0].HareketTipi, db.hareket[0].KullaniciID, db.hareket[0].KullaniciAd, db.hareket[0].KaynakBirimID], ["Çıkış", "7", "Ayşe Test", 2]);
  assert.match(db.hareket[0].Aciklama, /^Sesli asistan: "SF2 3 tane aldım"/);
  const tekrar = await sesliStokDus({ stokId: 2, miktar: 3, metin: "SF2 3 tane aldım", istekId: "abc123abc123" }, kisi);
  assert.equal(tekrar.hareketId, ilk.hareketId); assert.equal(db.hareket.length, 1, "aynı istek iki kez düşmemeli");
  assert.deepEqual(await sesliStokDus({ stokId: 2, miktar: 50, metin: "x", istekId: "abc123abc124" }, kisi), { yetersiz: true, mevcut: 7 });
  await assert.rejects(sesliStokDus({ stokId: 2, miktar: 1, metin: "x", istekId: "abc123abc125" }, { ...kisi, firmalar: ["Root"] }), /yetki/i);
  assert.equal(db.hareket.length, 1);
  await assert.rejects(sesliStokGeriAl(ilk.hareketId, { ...kisi, userId: "8" }), /bulunamadı/i);
  const g1 = await sesliStokGeriAl(ilk.hareketId, kisi); assert.equal(g1.kalan, 10); assert.deepEqual([db.hareket[1].HareketTipi, db.hareket[1].HedefBirimID], ["Giriş", 2]);
  await assert.rejects(sesliStokGeriAl(ilk.hareketId, kisi), /zaten/i); assert.equal(db.hareket.length, 2);
  assert.equal(db.commit + db.rollback, 7, "her transaction kapanmalı");
  console.log("PASS stok kaydı");

  // ── Doküman kaynağı: yetki, önbellek, arşiv ──
  const kys = [{ ID: 1, Kod: "P103", Baslik: "Kayıtların Yönetimi", Durum: "Yayında", UpdatedAt: new Date(1), Icerik: "<h1>Saklama</h1><p>Kayıtlar 5 yıl saklanır.</p>" }, { ID: 2, Kod: "T900", Baslik: "Eski Kayıt Talimatı", Durum: "Arşiv", UpdatedAt: new Date(1), Icerik: "<h1>Saklama</h1><p>Kayıtlar 99 yıl saklanır.</p>" }, { ID: 3, Kod: "F900", Baslik: "Dosyalı Form", Durum: "Yayında", DosyaVar: 1, UpdatedAt: new Date(1), Icerik: "<h1>Saklama</h1><p>Eski metin 77 yıl saklanır.</p>" }];
  let listeler = 0, bozuk = false; const okunan = [];
  havuz.request = () => { const p = {}; return { input(k, v) { p[k] = v; return this; }, async query(sql) {
    if (bozuk) throw new Error("bağlantı yok"); assert.match(sql, /^SELECT /, "yalnızca okunmalı");
    if (/IN \(/.test(sql)) { const idler = /IN \(([\d,]+)\)/.exec(sql)[1].split(",").map(Number); okunan.push(...idler); return { recordset: kys.filter(k => idler.includes(k.ID)) }; }
    listeler++; return { recordset: kys.filter(k => k.Durum !== p.Arsiv && k.Durum !== p.Silindi) };
  } }; };
  mock("lib/kysDokumanStore.ts", { ensureKysDokumanSchema: async () => {} });
  const { dokumanSor } = require("@/lib/sesliAsistan/dokumanKaynagi");
  const yetkili = { isAdmin: false, can: k => k === "laboratuvar.kys.dokuman-yonetimi" }, yetkisiz = { isAdmin: false, can: () => false }, soru = { metin: "kayıtlar kaç yıl saklanır", tur: "olasi" };
  assert.equal(await dokumanSor(soru, yetkisiz), null); assert.match((await dokumanSor({ ...soru, tur: "acik" }, yetkisiz)).mesaj, /yetkin yok/); assert.match((await dokumanSor({ ...soru, tur: "acik", okuma: { dokuman: 1, kok: 0, bolum: 0, cumle: 0 } }, yetkisiz)).mesaj, /yetkin yok/, "devam isteği de yetki ister"); assert.equal(listeler, 0);
  const [a1, a2] = await Promise.all([dokumanSor(soru, yetkili), dokumanSor(soru, yetkili)]); assert.match(a1.mesaj, /5 yıl/); assert.deepEqual(a1, a2); assert.equal(listeler, 1, "aynı anda gelen istekler tek kez yüklemeli"); assert.deepEqual(okunan, [1], "arşivdeki doküman okunmamalı");
  const saat = Date.now; try {
    Date.now = () => saat() + 61_000; kys[0] = { ...kys[0], UpdatedAt: new Date(2), Icerik: "<h1>Saklama</h1><p>Kayıtlar 10 yıl saklanır.</p>" }; assert.match((await dokumanSor(soru, yetkili)).mesaj, /10 yıl/, "değişen doküman yenilenmeli"); assert.deepEqual(okunan, [1, 1]);
    Date.now = () => saat() + 122_000; await dokumanSor(soru, yetkili); assert.deepEqual([listeler, okunan.length], [3, 2], "değişmeyen metin yeniden okunmamalı"); assert.match((await dokumanSor({ metin: "F900 formu", tur: "acik" }, yetkili)).mesaj, /okuyabileceğim metin yok/, "dosyalı dokümanın eski metni okunmamalı");
    Date.now = () => saat() + 183_000; kys[0] = { ...kys[0], Durum: "Silindi" }; assert.equal(await dokumanSor(soru, yetkili), null, "silinen doküman yanıtlanmamalı");
    Date.now = () => saat() + 244_000; bozuk = true; const hataYaz = console.error; console.error = () => {}; try { assert.equal(await dokumanSor(soru, yetkili), null); assert.match((await dokumanSor({ ...soru, tur: "acik" }, yetkili)).mesaj, /ulaşamıyorum/); } finally { console.error = hataYaz; }
    bozuk = false; kys[0] = { ...kys[0], Durum: "Yayında" }; assert.match((await dokumanSor(soru, yetkili)).mesaj, /10 yıl/, "hata önbellekte kalmamalı");
    // Yapay zekâ bağlıyken: cümle kurar; bulamazsa sorar; hata olursa aynen okur; yetkisize gitmez
    Date.now = () => saat() + 3_600_000 * 9; const gidenler = []; let soz = { bulundu: true, bolum: 1, yanit: "10 yıl saklıyoruz." }, durum = 200; const hataYaz2 = console.error; console.error = () => {}; try {
      const bag = { config: anahtarlar("anthropic"), fetcher: async (_, i) => { gidenler.push(JSON.parse(i.body).messages[0].content); return new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(soz) }] }), { status: durum }); } };
      let d = await dokumanSor(soru, yetkili, bag); assert.match(d.mesaj, /^10 yıl saklıyoruz\. Kaynak: P103/); assert(!("bulgu" in d));
      assert.equal(await dokumanSor(soru, yetkisiz, bag), null); assert.equal(gidenler.length, 1, "yetkisiz kişinin sorusuyla doküman gitmemeli");
      for (const s of ["P103 dokümanını aynen oku", "P103'ü okur musun", "P103"]) assert.match((await dokumanSor({ metin: s, tur: "acik" }, yetkili, bag)).mesaj, /Kayıtlar 10 yıl saklanır/, s); assert.equal(gidenler.length, 1, "aynen okuma isteği gönderilmemeli");
      d = await dokumanSor({ metin: "peki bunu kim imha edecek", tur: "olasi", onceki: d?.okuma ?? { dokuman: 1, kok: 0, bolum: 0, cumle: 0 } }, yetkili, bag); assert.match(d.mesaj, /Kaynak: P103/, "devam sorusu önceki dokümanda aranmalı");
      soz = { bulundu: true, bolum: 1, yanit: "45 dakika beklenir." }; assert.match((await dokumanSor({ metin: "peki kaç dakika beklenir", tur: "olasi", onceki: { dokuman: 1, kok: 0, bolum: 0, cumle: 0 } }, yetkili, bag)).mesaj, /tam yanıtını bulamadım/, "reddedilen yanıtın sorusu denetimsiz sohbete düşmemeli");
      soz = { bulundu: false, bolum: 0, yanit: "" }; assert.equal(await dokumanSor({ metin: "peki kaç yaşındasın", tur: "olasi", onceki: { dokuman: 1, kok: 0, bolum: 0, cumle: 0 } }, yetkili, bag), null, "ilgisiz söz sohbete kalmalı"); assert.match((await dokumanSor(soru, yetkili, bag)).mesaj, /tam yanıtını bulamadım/);
      durum = 401; const oncekiSayi = gidenler.length; assert.match((await dokumanSor(soru, yetkili, bag)).mesaj, /Saklama: Kayıtlar 10 yıl saklanır/, "yapay zekâ yoksa bölüm aynen okunmalı"); await dokumanSor(soru, yetkili, bag); assert.equal(gidenler.length, oncekiSayi + 1);
    } finally { console.error = hataYaz2; }
  } finally { Date.now = saat; }
  console.log("PASS doküman kaynağı");
})().catch(e => { process.stderr.write(`${e.stack ?? e}\n`); process.exitCode = 1; });
