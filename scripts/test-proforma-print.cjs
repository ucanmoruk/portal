/* eslint-disable @typescript-eslint/no-require-imports */
require("./register-local-ts.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { renderToStaticMarkup } = require("react-dom/server");
const { NextRequest } = require("next/server");
const { loadBankaBilgileri } = require("../lib/proformaBank.ts");
const { invoiceAccounts } = require("../lib/invoiceMailContent.ts");

require.extensions[".tsx"] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
}).outputText, filename);

function mock(name, exports) { require.cache[require.resolve(name)] = { exports }; }
mock("next/font/google", { JetBrains_Mono: () => ({ className: "test" }) });
mock("next-auth", { getServerSession: async () => ({ user: { name: "Test" } }) });
mock("../lib/auth.ts", { authOptions: {} });
mock("../lib/raporPdfBaseUrl.ts", { getRaporPdfBaseUrl: () => "https://example.test" });
const header = {
  ProformaNo: "PF-TEST", TarihText: "16.12.2026", KdvOran: 20, GenelIskonto: 0, GenelToplam: 1800,
  MusteriAd: "Sample Company Ltd.", MusteriAdres: "Sample address", MusteriEmail: "test@example.test",
  MusteriYetkili: "Example Customer", VergiNo: "TEST", Notlar: "INTERNAL_ONLY",
};
const line = { HizmetAdi: "Claim Ölçüm Testi", Adet: "4.00", Fiyat: 375, ParaBirimi: "EUR", Iskonto: 0 };
mock("../lib/db.ts", { cosmoPool: Promise.resolve({ request: () => ({
  input() { return this; },
  async query(sql) {
    assert.match(sql.trim(), /^SELECT/);
    if (sql.includes("FROM ProformaKalem")) {
      assert.match(sql, /s.AdEn AS HizmetAdiEn/);
      return { recordset: [line] };
    }
    return { recordset: [{ ...header, FirmaAd: header.MusteriAd }] };
  },
}) }) });
require("../lib/tcmbRates.ts").fetchTcmbTodayRates = async () => ({ EUR: { forexBuying: 50.125 } });
let pdf;
mock("../lib/chromiumPdf.ts", { renderUrlToPdf: async (url, options) => {
  pdf = { url, options };
  return Buffer.from("%PDF-Test");
} });

const Page = require("../app/proforma-print/[id]/page.tsx").default;
const { GET } = require("../app/api/proforma-print/[id]/pdf/route.ts");
const params = Promise.resolve({ id: "270" });
async function render(lang, pdfMode = "1") {
  return renderToStaticMarkup(await Page({ params, searchParams: Promise.resolve({ lang, pdfMode }) }));
}
function totals(html) {
  return Array.from(html.matchAll(/<span class="totals-label">([^<]+)<\/span><span class="totals-value">([^<]+)<\/span>/g),
    ([, label, amount]) => [label, amount]);
}

(async () => {
  delete process.env.PROFORMA_BANKA_JSON;
  const en = await render("en"), tr = await render("tr");
  assert.deepEqual(totals(en), [
    ["Total:", "1,500.00 EUR"], ["VAT (20%):", "300.00 EUR"], ["Amount Due:", "1,800.00 EUR"],
    ["TRY Equivalent:", "90,225.00 TRY (CBRT buying rate: 1 EUR = 50.125 TRY)"],
  ]);
  assert.match(en, /PROFORMA INVOICE/);
  assert.match(en, /Claim Substantiation Test/);
  assert.doesNotMatch(en, /INTERNAL_ONLY|PROFORMA FATURA|Ölçüm|İskonto|KDV|Ara Toplam|Sayfa:|TCMB|<button/);
  assert.match(tr, /PROFORMA FATURA/);
  assert.match(tr, /Claim Ölçüm Testi/);
  assert.doesNotMatch(tr, /Ara Toplam|İskonto|INTERNAL_ONLY/);
  for (const html of [tr, en]) {
    assert.equal(html.match(/DENITRIS/g)?.length, 1);
    assert.equal(html.match(/PF-TEST/g)?.length, 2);
    for (const account of invoiceAccounts) {
      assert.ok(html.includes(account.iban) && html.includes(account.paraBirimi + " IBAN"));
    }
  }
  const custom = { banka: "Test", hesapSahibi: "Example", iban: "TEST", paraBirimi: "EUR" };
  assert.equal(loadBankaBilgileri(JSON.stringify([custom]))[0].swift, undefined);
  assert.equal(loadBankaBilgileri(JSON.stringify([{ ...custom, swift: "EXAMPLE1" }]))[0].swift, "EXAMPLE1");
  assert.equal(loadBankaBilgileri("[]").length, 0);
  assert.equal(loadBankaBilgileri(JSON.stringify([{ ...invoiceAccounts[1], banka: "Denizbank" }]))[0].swift, "DENITRIS");
  for (const lang of ["tr", "en"]) {
    const tree = await Page({ params, searchParams: Promise.resolve({ lang }) });
    assert.ok(tree.props.toolbar.props.children[0].props.pdfUrl.endsWith("&lang=" + lang));
    assert.match(renderToStaticMarkup(tree), /aria-current="page"/);
    const result = await GET(new NextRequest("https://example.test/api/proforma-print/270/pdf?download=1&lang=" + lang), { params });
    assert.equal(result.status, 200);
    assert.ok(pdf.url.endsWith("/proforma-print/270?pdfMode=1" + (lang === "en" ? "&lang=en" : "")));
    assert.ok(pdf.options.footerTemplate.includes(lang === "en" ? "Page:" : "Sayfa:"));
    assert.ok(result.headers.get("content-disposition").includes(lang === "en" ? "Proforma_EN_" : "Proforma_Sample"));
  }
  header.GenelIskonto = 10;
  header.KdvOran = 0;
  header.GenelToplam = 1215;
  line.Iskonto = 10;
  line.HizmetAdiEn = "Catalogue name";
  const discounted = await render("tr");
  assert.deepEqual(totals(discounted).slice(0, 5), [
    ["Toplam:", "1.350,00 EUR"], ["İskonto (%10):", "−135,00 EUR"], ["Ara Toplam:", "1.215,00 EUR"],
    ["KDV (%0):", "0,00 EUR"], ["Ödenecek Tutar:", "1.215,00 EUR"],
  ]);
  const enDiscount = await render("en");
  assert.match(enDiscount, /Catalogue name/);
  assert.deepEqual(totals(enDiscount)[2], ["Subtotal:", "1,215.00 EUR"]);
  console.log("PASS: proforma TR/EN, discount, zero VAT, bank details, FX and PDF language.");
})().catch(error => { console.error(error); process.exitCode = 1; });
