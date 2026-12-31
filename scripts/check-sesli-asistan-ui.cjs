/* eslint-disable @typescript-eslint/no-require-imports */
// Gerçek asistan bileşenlerini telefon boyutunda Chrome'da çalıştırır: ses tanıma taklit edilir,
// kameraya barkodlu görüntü verilir, sunucu yanıtı gerçek diyalog kodundan gelir. Veritabanına bağlanmaz.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), ts = require("typescript");
require("./register-local-ts.cjs");
const { asistanYanitla } = require("@/lib/sesliAsistan/diyalog"), { bolumlere, dizinle, dokumanYaniti } = require("@/lib/sesliAsistan/dokuman");
const dokumanlar = dizinle([{ id: 7, kod: "K.SOP.01", baslik: "Kozmetik ve Temizlik Ürünlerinde pH Tayini Analiz Talimatı", yayinda: false, bolumler: bolumlere(`<h1>3. Uygulama</h1><h2>3.3.4 Şampuan Numunelerinin Analizi</h2><p>${"Sıvı şampuanlar doğrudan pH metre ile ölçülür. Katı ve kıvamlı şampuanlarda 10 g numune behere tartılır. Üzerine 90 ml saf su ilave edilir. ".repeat(4)}</p>`) }]);
const { chromium } = require("C:/Users/dazzl/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const kok = path.resolve(__dirname, ".."), cikti = path.resolve(process.argv[2] || path.join(kok, "tmp/asistan-check"));
fs.mkdirSync(cikti, { recursive: true });

// ── Küçük paketleyici: TSX + CommonJS bağımlılıkları tek dosyada toplar ──
function paketle(giris) {
  const moduller = new Map();
  const ekle = dosya => {
    if (moduller.has(dosya)) return moduller.get(dosya).id;
    const kayit = { id: moduller.size, kod: "" }; moduller.set(dosya, kayit);
    if (dosya.endsWith(".css")) { kayit.kod = "module.exports={__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};"; return kayit.id; }
    let kod = fs.readFileSync(dosya, "utf8");
    if (/\.tsx?$/.test(dosya)) kod = ts.transpileModule(kod, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const coz = ad => {
      const taban = ad.startsWith("@/") ? path.join(kok, ad.slice(2)) : ad.startsWith(".") ? path.resolve(path.dirname(dosya), ad) : null;
      if (taban) for (const uzanti of ["", ".ts", ".tsx", ".js", "/index.js"]) if (fs.existsSync(taban + uzanti) && fs.statSync(taban + uzanti).isFile()) return taban + uzanti;
      return require.resolve(ad, { paths: [path.dirname(dosya), kok] });
    };
    kayit.kod = kod.replace(/\brequire\(["']([^"']+)["']\)/g, (_, ad) => `require(${ekle(coz(ad))})`);
    return kayit.id;
  };
  ekle(giris);
  return `var process={env:{NODE_ENV:"production"}};(()=>{const m=[${[...moduller.values()].map(k => `function(module,exports,require){${k.kod}\n}`).join(",")}],c={};const r=i=>{if(!c[i]){c[i]={exports:{}};m[i](c[i],c[i].exports,r);}return c[i].exports;};r(0);})();`;
}
const giris = path.join(cikti, "giris.tsx");
fs.writeFileSync(giris, `import { createRoot } from "react-dom/client"; import AsistanButonu from "@/components/asistan/AsistanButonu"; createRoot(document.getElementById("kok")!).render(<><p>Portal sayfası</p><AsistanButonu ad="Ayşe" /></>);`);
const css = fs.readFileSync(path.join(kok, "app/globals.css"), "utf8").replace(/^@(?:import|source).*$/gm, "") + fs.readFileSync(path.join(kok, "components/asistan/asistan.module.css"), "utf8");
const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="kok"></div><script>${paketle(giris).replace(/<\/script/g, "<\\/script")}</script></body></html>`;

// ── Kameraya verilecek barkodlu video (y4m) ──
function barkodVideosu(kod) {
  const h = {}; require("jsbarcode")(h, kod, { format: "EAN13", flat: true });
  const bit = h.encodings.map(e => e.data).join(""), w = 640, y = 480, kare = Buffer.alloc(w * y * 1.5, 128);
  for (let j = 0; j < y; j++) for (let i = 0; i < w; i++) { const m = Math.floor((i - 130) / 4); kare[j * w + i] = j > 150 && j < 330 && bit[m] === "1" ? 30 : 215; }
  const dosya = path.join(cikti, "barkod.y4m");
  fs.writeFileSync(dosya, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${y} F10:1 Ip A1:1 C420jpeg\n`), ...Array(3).fill([Buffer.from("FRAME\n"), kare]).flat()]));
  return dosya;
}

const sahteSes = ({ tanimaYok, izinYok, selam, acilmaz, kisaUyku }) => {
  if (!selam) try { localStorage.setItem("asistan-selam", `Ayşe|${new Date().toLocaleDateString("tr-TR")}`); } catch { /* boş sayfa */ }
  if (kisaUyku) { const st = window.setTimeout.bind(window); window.setTimeout = (f, ms, ...a) => st(f, ms === 900_000 ? 900 : ms, ...a); } // 15 dakikalık ad bekleme sınırı
  const gercekSaat = Date.now.bind(Date); window.kayma = 0; Date.now = () => gercekSaat() + window.kayma;
  window.konusulan = []; window.etkin = null; window.baslama = 0;
  class Tanima { start() { window.baslama++; window.etkin = this; if (izinYok) setTimeout(() => { this.onerror?.({ error: "not-allowed" }); this.onend?.(); }, 10); else if (acilmaz) setTimeout(() => this.onend?.(), 30); else setTimeout(() => { if (window.etkin === this) this.onstart?.(); }, 5); } stop() { setTimeout(() => { if (window.etkin === this) window.etkin = null; this.onend?.(); }, 5); } abort() { if (window.etkin === this) window.etkin = null; } }
  window.SpeechRecognition = window.webkitSpeechRecognition = tanimaYok ? undefined : Tanima;
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  let son; Object.defineProperty(window, "speechSynthesis", { value: { getVoices: () => [], cancel() { const u = son; son = null; u?.onend?.(); }, speak(u) { if (!u.text) return; window.konusulan.push(u.text); window.dinlerkenKonustu ||= Boolean(window.etkin); son = u; setTimeout(() => { if (son === u) { son = null; u.onend?.(); } }, window.konusmaMs ?? 40); } } });
  const olay = (adaylar, isFinal) => ({ results: [Object.assign(adaylar.map(transcript => ({ transcript })), { isFinal })] });
  window.sus = hata => { const t = window.etkin; window.etkin = null; t.onerror?.({ error: hata }); t.onend?.(); };
  window.soyle = (adaylar, isFinal = true) => window.etkin.onresult(olay([].concat(adaylar), isFinal));
};

(async () => {
  const videoDosyasi = barkodVideosu("8692787045309");
  const tarayici = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${videoDosyasi}`] });
  const hatalar = [];
  async function sayfaAc(ayar = {}, viewport = { width: 375, height: 812 }) {
    const stoklar = [{ id: 2, kod: "SF2", ad: "Plastik Petri Kabı 90 mm", barkod: "8691302183281", birim: "Adet", stokMiktari: 2972, kritikLimit: 0 }, { id: 110, kod: "B10", ad: "Sabouraud Dextrose Agar (SDA)", barkod: "8692787045309", birim: "g", stokMiktari: 500, kritikLimit: 0 }];
    const kayit = { dusulen: [], istekler: [], govdeler: [], kopar: 0 };
    const baglam = await tarayici.newContext({ viewport, permissions: ["camera"], hasTouch: true });
    const s = await baglam.newPage();
    s.on("pageerror", e => hatalar.push(e.message)); s.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) hatalar.push(m.text()); });
    await s.addInitScript(sahteSes, ayar);
    await s.route("http://localhost/**", async r => {
      if (!r.request().url().endsWith("/api/asistan/komut")) return r.fulfill({ contentType: "text/html", body: html });
      const govde = r.request().postDataJSON(); kayit.istekler.push(govde.istekId); kayit.govdeler.push(govde);
      if (kayit.kopar-- > 0) return r.abort();
      await new Promise(b => setTimeout(b, ayar.gecikme ?? 0));
      return r.fulfill({ json: await asistanYanitla(govde, stoklar, {
        dus: async i => { const st = stoklar.find(x => x.id === i.stokId); st.stokMiktari -= i.miktar; kayit.dusulen.push([st.kod, i.miktar, i.metin]); return { hareketId: kayit.dusulen.length, kalan: st.stokMiktari, zaman: "2026-12-31 10:15:00" }; },
        dokuman: async i => dokumanYaniti(dokumanlar, i),
        sohbet: async () => ({ mesaj: "Ben de iyiyim, sağ ol!", duygu: "mutlu" }),
        geriAl: async () => { const [kod, miktar] = kayit.dusulen.pop(); return { kod, ad: "", birim: "Adet", miktar, kalan: 2972 }; } }) });
    });
    await s.goto("http://localhost/");
    const durum = d => s.waitForFunction(x => document.querySelector("dialog")?.dataset.durum === x, d, { timeout: 8000, polling: 20 });
    const dinliyor = () => s.waitForFunction(() => window.etkin, null, { timeout: 8000, polling: 20 });
    const tasmaYok = async ad => assert.deepEqual(await s.evaluate(() => {
      const d = document.querySelector("dialog"), disari = [...d.querySelectorAll("button, input, p, svg, dialog span")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1); }).map(e => `${e.tagName}.${e.className.baseVal ?? e.className}`);
      return d.scrollHeight > d.clientHeight + 1 || d.scrollWidth > d.clientWidth + 1 ? [...disari, "kaydırma"] : disari;
    }), [], `${ad} taşma`);
    return { s, kayit, durum, dinliyor, tasmaYok, ac: () => s.getByRole("button", { name: "Sesli asistanı aç" }).click(), cek: ad => s.screenshot({ path: path.join(cikti, `${ad}.png`) }), soyle: async (a, f) => { await dinliyor(); await s.evaluate(([x, y]) => window.soyle(x, y), [a, f ?? true]); } };
  }

  const senaryolar = {
    async sesliAkis() {
      const p = await sayfaAc({ gecikme: 350 }); await p.cek("0-dugme"); await p.ac(); await p.dinliyor();
      const zemin = await p.s.evaluate(() => { const d = document.querySelector("dialog"), r = d.getBoundingClientRect(); return [getComputedStyle(d).backgroundColor, r.width, r.height]; });
      assert.deepEqual(zemin, ["rgb(0, 0, 0)", 375, 812]); await p.cek("1-dinliyor");
      await p.soyle("SF2 üç", false); await p.durum("duyuyor"); await p.s.waitForTimeout(250); await p.cek("2-duyuyor");
      await p.s.evaluate(() => { window.konusmaMs = 600; window.soyle(["SF2 3 tane aldım"]); });
      await p.durum("dusunuyor"); await p.s.waitForTimeout(250); await p.cek("3-dusunuyor"); await p.tasmaYok("düşünüyor");
      await p.durum("konusuyor"); await p.s.waitForTimeout(300); await p.cek("4-konusuyor");
      await p.dinliyor(); await p.s.waitForTimeout(300); await p.cek("5-dustu");
      assert.deepEqual(p.kayit.dusulen, [["SF2", 3, "SF2 3 tane aldım"]]);
      assert.match(await p.s.locator("dialog").innerText(), /31\.12\.2026 10:15/);
      await p.s.evaluate(() => { window.konusmaMs = 40; });
      await p.soyle("geri al"); await p.durum("konusuyor"); await p.dinliyor(); assert.equal(p.kayit.dusulen.length, 0);
      await p.soyle("B105 gram tarttım"); await p.durum("konusuyor"); await p.dinliyor(); await p.s.waitForTimeout(300); await p.cek("6-soru"); assert.equal(p.kayit.dusulen.length, 0);
      await p.soyle("evet"); await p.durum("konusuyor"); await p.dinliyor(); assert.deepEqual(p.kayit.dusulen, [["B10", 5, "B105 gram tarttım"]]);
      await p.soyle("SF99 3 tane aldım"); await p.durum("konusuyor"); await p.dinliyor(); await p.s.waitForTimeout(300); await p.cek("7-bulunamadi");
      assert.equal(await p.s.evaluate(() => Boolean(window.dinlerkenKonustu)), false, "robot konuşurken dinlememeli");
      await p.soyle("kaput", false); await p.s.locator("dialog").waitFor({ state: "detached", timeout: 3000 });
      const n = await p.s.evaluate(() => window.baslama); await p.s.waitForTimeout(600); assert.equal(await p.s.evaluate(() => window.baslama), n, "kapanınca mikrofon yeniden açılmamalı");
      await p.ac(); await p.dinliyor(); // ikinci kez açılabilmeli
    },
    async selamVeSohbet() {
      const p = await sayfaAc({ selam: true }); await p.s.evaluate(() => { window.konusmaMs = 2500; }); await p.ac(); await p.durum("konusuyor"); await p.s.waitForTimeout(250); await p.cek("12-selam"); await p.tasmaYok("selam");
      assert.deepEqual(await p.s.evaluate(() => window.konusulan), ["Merhaba Ayşe! Ben Boncuk. Bugün nasılsın?"]); assert.equal(await p.s.evaluate(() => window.etkin), null, "selam verirken dinlememeli");
      await p.s.evaluate(() => { window.konusmaMs = 40; });
      await p.soyle("iyiyim sen nasılsın"); await p.durum("konusuyor"); await p.dinliyor(); assert.equal(p.kayit.govdeler[0].sohbetSuruyor, true); assert.deepEqual(p.kayit.govdeler[0].gecmis, [{ rol: "robot", metin: "Merhaba Ayşe! Ben Boncuk. Bugün nasılsın?" }]);
      await p.soyle("evet"); await p.durum("konusuyor"); await p.dinliyor(); assert.deepEqual(p.kayit.govdeler[1].gecmis.map(g => g.rol), ["robot", "kisi", "robot"]);
      await p.soyle("SF2 3 tane aldım"); await p.durum("konusuyor"); await p.dinliyor(); assert.equal(p.kayit.dusulen.length, 1, "sohbetten sonra stok komutu çalışmalı"); await p.soyle("geri al"); await p.durum("konusuyor"); await p.dinliyor(); assert.deepEqual([p.kayit.govdeler[3].sohbetSuruyor, p.kayit.dusulen.length], [false, 0]);
      await p.soyle("Boncuk"); await p.durum("konusuyor"); await p.dinliyor(); assert.equal((await p.s.evaluate(() => window.konusulan)).at(-1), "Efendim Ayşe?"); assert.equal(p.kayit.istekler.length, 4, "yalnız adı söylenince sunucuya gidilmemeli");
      await p.soyle("SF2"); await p.durum("konusuyor"); await p.dinliyor(); await p.soyle("Boncuk"); await p.durum("konusuyor"); await p.dinliyor(); assert.match((await p.s.evaluate(() => window.konusulan)).at(-1), /Kaç adet/, "bekleyen soru yinelenmeli");
      await p.soyle("Boncuk kaput", false); await p.s.locator("dialog").waitFor({ state: "detached", timeout: 3000 });
      await p.ac(); await p.dinliyor(); await p.s.waitForTimeout(200); assert.equal((await p.s.evaluate(() => window.konusulan)).filter(k => k.startsWith("Merhaba")).length, 1, "günde bir kez selam");
    },
    async isimleUyanma() {
      const uyut = async p => { await p.dinliyor(); await p.s.evaluate(() => { window.kayma += 91_000; window.sus("no-speech"); }); await p.durum("uyuyor"); await p.dinliyor(); };
      const p = await sayfaAc(); await p.ac(); await p.dinliyor(); await p.s.evaluate(() => { window.konusmaMs = 800; window.kayma += 91_000; window.sus("no-speech"); }); await p.durum("konusuyor"); await p.s.evaluate(() => { window.konusmaMs = 40; }); assert.equal(await p.s.evaluate(() => window.etkin), null, "adını söylerken dinlememeli, yoksa kendini uyandırır"); await p.durum("uyuyor"); await p.dinliyor(); assert.match((await p.s.evaluate(() => window.konusulan)).at(-1), /Boncuk/); await p.s.waitForTimeout(250); await p.cek("13-adini-bekliyor"); await p.tasmaYok("uyku"); assert.match(await p.s.locator("dialog").innerText(), /“Boncuk” de/);
      await p.soyle("yarın toplantı saat üçte SF2 3 tane aldım"); await p.s.waitForTimeout(500); assert.equal(await p.s.evaluate(() => document.querySelector("dialog").dataset.durum), "uyuyor"); assert.equal(p.kayit.istekler.length, 0, "uykuda adı geçmeyen söz sunucuya gitmemeli"); assert.doesNotMatch(await p.s.locator("dialog").innerText(), /toplantı/);
      await p.soyle("Boncuk"); await p.durum("konusuyor"); await p.dinliyor(); await p.durum("dinliyor"); assert.equal((await p.s.evaluate(() => window.konusulan)).at(-1), "Efendim Ayşe?");
      const n = await p.s.evaluate(() => window.konusulan.length); await uyut(p); assert.equal(await p.s.evaluate(() => window.konusulan.length), n, "uyku sözü bir kez söylenmeli");
      await p.soyle("Boncuk"); await p.durum("konusuyor"); await p.dinliyor(); assert.notEqual((await p.s.evaluate(() => window.konusulan)).at(-1), "Efendim Ayşe?", "her seslenişte aynı söz söylenmemeli");
      await uyut(p); await p.soyle("Hey Boncuk SF2 3 tane aldım"); await p.durum("konusuyor"); await p.dinliyor(); assert.deepEqual(p.kayit.dusulen, [["SF2", 3, "SF2 3 tane aldım"]]);
      await uyut(p); await p.soyle(["SF2 3 tane aldım", "Boncuk 3 tane aldım"]); await p.durum("konusuyor"); await p.dinliyor(); assert.equal(p.kayit.dusulen.length, 1, "adın geçmediği aday uygulanmamalı"); assert.match((await p.s.evaluate(() => window.konusulan)).at(-1), /Hangi stok/);
      await uyut(p); await p.soyle("maaşlar yattı mı Boncuk", false); await p.durum("duyuyor"); assert.doesNotMatch(await p.s.locator("dialog").innerText(), /maaş/, "uykuda addan önceki söz ekrana yazılmamalı"); await p.s.evaluate(() => window.sus("no-speech")); await p.durum("uyuyor");
      const k = await sayfaAc({ kisaUyku: true }); await k.ac(); await uyut(k); await k.s.waitForFunction(() => !window.etkin && !/Boncuk/.test(document.querySelector("dialog").innerText), null, { polling: 20, timeout: 3000 }); await k.s.waitForTimeout(600); assert.equal(await k.s.evaluate(() => window.etkin), null, "tanıma bitiş olayı vermese de süre dolunca mikrofon kapanmalı");
      await k.s.getByRole("button", { name: "Dinlemeyi yeniden başlat" }).click(); await k.dinliyor(); await k.durum("dinliyor"); await k.s.waitForTimeout(1000); await k.durum("dinliyor");
      // Ortam konuşması robotu süresiz uyanık tutmamalı
      const o = await sayfaAc(); await o.ac(); let kez = 0; for (; kez < 20 && await o.s.evaluate(() => document.querySelector("dialog").dataset.durum) !== "uyuyor"; kez++) { await o.dinliyor(); await o.s.evaluate(() => { window.kayma += 60_000; window.soyle(["yarın hava güzel olacakmış"]); }); await o.durum("konusuyor"); await o.s.waitForFunction(() => window.etkin, null, { polling: 20, timeout: 3000 }); }
      assert(kez >= 3 && kez <= 7, `sohbet 5 dakikada uykuya geçmeli, ${kez}`);
      const gizle = v => p.s.evaluate(x => { Object.defineProperty(document, "hidden", { value: x, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, v);
      await gizle(true); await p.durum("uyuyor"); assert.equal(await p.s.evaluate(() => window.etkin), null, "gizliyken mikrofon kapalı olmalı"); await gizle(false); await p.soyle("Boncuk"); await p.durum("konusuyor"); await p.dinliyor();
      await uyut(p); await p.soyle("kaput"); await p.s.locator("dialog").waitFor({ state: "detached", timeout: 3000 });
    },
    async dokumanlar() {
      await Promise.all([[375, 812], [320, 568], [812, 375]].map(async ([width, height]) => {
        const p = await sayfaAc({}, { width, height }); await p.ac(); await p.soyle("şampuanda pH nasıl ölçülür"); await p.durum("konusuyor"); await p.dinliyor(); await p.s.waitForTimeout(250); await p.cek(`15-dokuman-${width}`); await p.tasmaYok(`doküman ${width}`);
        const bag = p.s.getByRole("link", { name: /K\.SOP\.01/ }); assert.deepEqual(await bag.evaluate(a => [a.getAttribute("href"), a.target, a.innerText.includes("Yayında değil"), a.getBoundingClientRect().height >= 44]), ["/laboratuvar/kys/dokuman-yonetimi/7", "_blank", true, true]);
        assert.equal(await p.s.evaluate(() => Boolean(window.dinlerkenKonustu)), false, "uzun metin parça parça okunurken dinlememeli"); const n = await p.s.evaluate(() => window.konusulan.length); assert(n >= 2, "uzun metin parçalara bölünmeli");
        assert((await p.s.evaluate(() => window.konusulan)).every(k => k.length <= 170), "tek seslendirme uzun olmamalı");
        await p.soyle("Boncuk"); await p.durum("konusuyor"); await p.dinliyor(); assert.match((await p.s.evaluate(() => window.konusulan)).at(-1), /devam edeyim mi/, "bekleyen okuma hatırlatılmalı");
        await p.soyle("Boncuk devam et"); await p.durum("konusuyor"); await p.dinliyor(); assert.equal(await bag.count(), 1); assert.doesNotMatch(await p.s.getByRole("status").innerText(), /K SOP/); await p.tasmaYok(`devam ${width}`);
        await p.soyle("SF2 3 tane aldım"); await p.durum("konusuyor"); await p.dinliyor(); assert.equal(await bag.count(), 0, "stok işine geçince kaynak kalkmalı"); assert.equal(p.kayit.dusulen.length, 1);
      }));
    },
    async barkod() {
      const p = await sayfaAc(); await p.ac(); await p.soyle("barkod okut"); await p.durum("barkod"); await p.s.waitForFunction(() => document.querySelector("video")?.videoWidth, null, { polling: 20 });
      await p.cek("8-barkod"); await p.durum("konusuyor"); assert.match((await p.s.evaluate(() => window.konusulan)).join(" "), /B10.*Kaç gram/);
      assert.equal(await p.s.locator("video").count(), 0, "okuyunca kamera kapanmalı");
      await p.soyle("5 g tarttım"); await p.durum("konusuyor"); await p.dinliyor(); assert.deepEqual(p.kayit.dusulen, [["B10", 5, "5 g tarttım"]]);
      await p.s.keyboard.type("8691302183281"); await p.s.keyboard.press("Enter"); await p.durum("konusuyor"); assert.match((await p.s.evaluate(() => window.konusulan)).at(-1), /SF2/);
    },
    async kopma() {
      const p = await sayfaAc(); await p.ac(); p.kayit.kopar = 1; await p.soyle("SF2 3 tane aldım"); await p.durum("konusuyor");
      assert.equal(p.kayit.istekler.length, 2); assert.equal(new Set(p.kayit.istekler).size, 1, "yineleme aynı istekId ile gitmeli"); assert.equal(p.kayit.dusulen.length, 1);
      await p.dinliyor(); await p.soyle("SF2 iki tane", false); await p.durum("konusuyor"); assert.equal(p.kayit.dusulen.length, 2, "Safari: bitiş olayı gelmese de cümle işlenmeli");
      await p.dinliyor(); await p.s.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }); await p.durum("uyuyor"); assert.equal(await p.s.evaluate(() => window.etkin), null); await p.s.waitForTimeout(250); await p.cek("9-uyuyor");
      await p.s.evaluate(() => Object.defineProperty(document, "hidden", { value: false, configurable: true })); await p.s.getByRole("button", { name: "Dinlemeyi yeniden başlat" }).click(); await p.dinliyor();
    },
    async yarislar() {
      const gizle = (p, v) => p.s.evaluate(x => { Object.defineProperty(document, "hidden", { value: x, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, v), yuz = p => p.s.getByRole("button", { name: "Dinlemeyi yeniden başlat" }).click();
      const p = await sayfaAc({ gecikme: 500 }); await p.ac(); await p.soyle("SF2 3 tane aldım"); await p.durum("dusunuyor"); await gizle(p, true); await gizle(p, false); await yuz(p);
      assert.equal(await p.s.evaluate(() => window.etkin), null, "istek sürerken dinlememeli"); await p.durum("konusuyor"); await p.dinliyor(); assert.equal(p.kayit.dusulen.length, 1);
      assert.equal(await p.s.evaluate(() => Boolean(window.dinlerkenKonustu)), false);
      await p.soyle("B105 gram tarttım"); await p.durum("konusuyor"); await p.dinliyor(); await gizle(p, true); await p.durum("uyuyor"); await gizle(p, false); await yuz(p); await p.soyle("tamam"); await p.durum("konusuyor"); await p.dinliyor(); assert.equal(p.kayit.dusulen.length, 1, "uykudan sonra eski onay geçersiz olmalı");
      const n = p.kayit.istekler.length; await p.soyle("SF2 1 tane", false); await p.s.evaluate(() => { const t = window.etkin; t.onerror({ error: "network" }); t.onend(); }); await p.s.waitForTimeout(700); assert.equal(p.kayit.istekler.length, n, "hatayla yarım kalan söz gönderilmemeli");
      const q = await sayfaAc(); await q.ac(); await q.dinliyor(); await q.s.evaluate(() => { window.konusmaMs = 900; }); await q.soyle("SF2"); await q.durum("konusuyor"); await q.s.keyboard.type("8692787045309"); await q.s.keyboard.press("Enter"); await q.s.waitForFunction(() => window.konusulan.length === 2, null, { polling: 20 }); await q.s.waitForTimeout(300);
      assert.equal(await q.s.evaluate(() => window.etkin), null, "yeni cümle sürerken dinlememeli"); await q.dinliyor();
    },
    async mikrofonsuz() {
      for (const [ad, ayar] of [["10-izin-yok", { izinYok: true }], ["11-tarayici-yok", { tanimaYok: true }], ["14-mikrofon-acilmiyor", { acilmaz: true, selam: true }]]) {
        const p = await sayfaAc(ayar, { width: 320, height: 568 }); await p.ac(); await p.durum("durdu"); await p.s.waitForTimeout(250); await p.cek(ad); await p.tasmaYok(ad);
        await p.s.getByLabel("Komut", { exact: true }).fill("SF2 3 tane aldım"); await p.s.getByRole("button", { name: "Gönder" }).click(); await p.durum("konusuyor"); assert.equal(p.kayit.dusulen.length, 1);
        await p.durum("durdu"); await p.s.waitForTimeout(200); assert.match(await p.s.getByRole("status").innerText(), /düştüm/, "sonuç mesajı ezilmemeli");
        await p.s.getByRole("button", { name: "Asistanı kapat" }).click(); await p.s.locator("dialog").waitFor({ state: "detached", timeout: 3000 });
      }
    },
    async boyutlar() {
      await Promise.all([[320, 568], [414, 896], [812, 375], [768, 1024]].map(async ([width, height]) => {
        const p = await sayfaAc({}, { width, height }); await p.ac(); await p.soyle("SF2"); await p.durum("konusuyor"); await p.dinliyor(); await p.s.waitForTimeout(250); await p.cek(`boyut-${width}`);
        await p.tasmaYok(`${width}x${height}`);
      }));
    },
  };
  try {
    const sonuc = await Promise.allSettled(Object.entries(senaryolar).map(async ([ad, f]) => { await f(); console.log("PASS", ad); }));
    sonuc.forEach((r, i) => { if (r.status === "rejected") { process.exitCode = 1; console.error("FAIL", Object.keys(senaryolar)[i], r.reason.message.slice(0, 600)); } });
    if (hatalar.length) { process.exitCode = 1; console.error("Tarayıcı hataları:", [...new Set(hatalar)].slice(0, 5)); }
  } finally { await tarayici.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
