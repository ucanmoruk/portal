/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const assert = require("node:assert/strict");
const ts = require("typescript");

const conjunctions = new Set(["ve", "ile", "veya", "yahut", "veyahut", "ya", "da", "de", "ki", "ama", "fakat", "ancak", "lakin", "çünkü", "zira", "oysa", "oysaki", "hem", "ne", "ise"]);
const exceptions = new Map(["pH", "SLS", "SLES", "YGG", "QC", "DKD", "UNIQUE", "mUnique"].map(word => [word.toLocaleLowerCase("tr-TR"), word]));
function titleCase(value) {
  return value.normalize("NFC").replace(/[\p{L}\p{M}]+/gu, word => {
    const lower = word.toLocaleLowerCase("tr-TR");
    if (exceptions.has(lower)) return exceptions.get(lower);
    if (conjunctions.has(lower)) return lower;
    return lower.charAt(0).toLocaleUpperCase("tr-TR") + lower.slice(1);
  });
}
assert.equal(titleCase("DETERJAN VE KOZMETİK ÜRÜNLERDE pH TAYİNİ"), "Deterjan ve Kozmetik Ürünlerde pH Tayini");
assert.equal(titleCase("ALKOLMETRE İLE ALKOL DERECESİNİN TAYİNİ"), "Alkolmetre ile Alkol Derecesinin Tayini");
assert.equal(titleCase("SLS VE SLES / YGG ve QC"), "SLS ve SLES / YGG ve QC");
assert.equal(titleCase("mUnique Yazılım Kullanma Talimatı"), "mUnique Yazılım Kullanma Talimatı");

async function main() {
  process.loadEnvFile(path.resolve(__dirname, "../.env.local"));
  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (request, parent, ...args) {
    return resolve.call(this, request.startsWith("@/") ? path.resolve(__dirname, "..", request.slice(2)) : request, parent, ...args);
  };
  require.extensions[".ts"] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020, esModuleInterop:true },
  }).outputText, file);
  const pool = await require("../lib/db.ts").cosmoPool;
  const apply = process.argv.includes("--apply");
  const transaction = await pool.transaction();
  await transaction.begin();
  try {
    const rows = (await transaction.request().query("SELECT ID,Kod,Baslik FROM KysDokuman ORDER BY ID")).recordset;
    const changes = rows.map(row => ({ id:Number(row.ID), kod:row.Kod, before:row.Baslik, after:titleCase(row.Baslik) })).filter(row => row.before !== row.after);
    if (!apply) { console.log(JSON.stringify({ total:rows.length, changes:changes.length, preview:changes.slice(-8) },null,2)); await transaction.rollback(); return; }
    const directory = path.resolve(__dirname, "../outputs/kys-document-title-case-2026-10-28");
    fs.mkdirSync(directory, { recursive:true });
    const backup = path.join(directory, `titles-${Date.now()}.json`);
    fs.writeFileSync(backup, JSON.stringify({ createdAt:new Date().toISOString(),changes },null,2), { flag:"wx" });
    for (const change of changes) {
      const result = await transaction.request().input("id",change.id).input("before",change.before).input("after",change.after)
        .query("UPDATE KysDokuman SET Baslik=@after WHERE ID=@id AND Baslik=@before");
      if (result.rowsAffected[0] !== 1) throw new Error(`Concurrent change for document ${change.id}; rolled back.`);
    }
    const verified = (await transaction.request().query("SELECT ID,Baslik FROM KysDokuman ORDER BY ID")).recordset;
    for (const change of changes) assert.equal(verified.find(row => Number(row.ID)===change.id)?.Baslik,change.after);
    await transaction.commit();
    console.log(JSON.stringify({ total:rows.length, updated:changes.length, verified:true, backup }));
  } catch (error) { await transaction.rollback(); throw error; }
}
main().then(() => process.exit(0)).catch(error => { console.error(error.message); process.exit(1); });
