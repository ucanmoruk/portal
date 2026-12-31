/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
require("./register-local-ts.cjs");

const queries = [];
const pool = {
  request() {
    const params = {};
    return {
      input(key, value) { params[key] = value; return this; },
      async query(sql) {
        queries.push({ sql, params });
        if (sql.includes("INFORMATION_SCHEMA.TABLES")) {
          return { recordset: ["NKR_RaporOnay", "NKR_LabKabul", "NKR_RaporDurumOverride", "NKR_Log", "NKR_RaporDuzenleme"].map(TABLE_NAME => ({ TABLE_NAME })) };
        }
        if (sql.includes("SELECT TOP 1 ID")) {
          return { recordset: [{ ID: params.format === "Genel" ? 1 : 2, RaporFormati: params.format, DisRaporKodu: "TEST" }] };
        }
        if (sql.includes("SELECT RaporNo, Revno")) return { recordset: [{ RaporNo: "123", Revno: "3" }] };
        return { recordset: [] };
      },
    };
  },
};

for (const [name, exports] of Object.entries({
  "next-auth": { getServerSession: async () => ({ user: { userId: 7 } }) },
  "@/lib/auth": { authOptions: {} },
  "@/lib/db": { cosmoPool: pool },
  "@/lib/numuneWorkspace": { checkNumuneWorkspace: async () => null },
})) require.cache[require.resolve(name)] = { exports };

const { POST } = require("../app/api/rapor-takip/[nkrId]/revize/route.ts");
const run = async body => {
  queries.length = 0;
  return POST({ json: async () => ({ format: "Genel", ...body }) }, { params: Promise.resolve({ nkrId: "123" }) });
};
const matching = pattern => queries.filter(q => pattern.test(q.sql));

(async () => {
  for (const extra of [{}, { sebep: "stale", aciklama: "stale" }]) {
    const result = await (await run({ mode: "reopen", ...extra })).json();
    assert.equal(result.mode, "reopen");
    assert.equal(result.yeniRev, 3);
    assert.equal(matching(/UPDATE NKR SET Revno|Notlar =|DELETE FROM NKR_LabKabul/).length, 0);
    assert.deepEqual(matching(/UPDATE NKR_RaporOnay/).map(q => q.params.id), [1, 2]);
    assert.equal(matching(/SET Kilitli = 0/).length, 2);
    assert.equal(matching(/Onay Bekleniyor/).length, 2);
  }
  for (const mode of ["revision", "unknown"]) {
    assert.equal((await run({ mode, sebep: " " })).status, 400);
    assert.equal(queries.length, 0);
  }
  const result = await (await run({ mode: "revision", sebep: "test" })).json();
  assert.equal(result.yeniRev, 4);
  assert.equal(matching(/UPDATE NKR SET Revno/).length, 1);
  assert.equal(matching(/DELETE FROM NKR_LabKabul/).length, 2);
  assert.match(matching(/Notlar =/)[0].params.notlar, /TEST-03.*test.*TEST-04/);
  console.log("PASS: correction and revision for linked reports (mock database)");
})().catch(error => { console.error(error); process.exitCode = 1; });
