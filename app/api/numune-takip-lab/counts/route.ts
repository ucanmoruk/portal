import { approvalFormatSql } from "@/lib/raporApprovalFormatSql";
import { currentLabYear } from "@/lib/labTerminYears";
import { numuneWorkspaceSql } from "@/lib/numuneWorkspace";
import { getLabScope, labScopeSql } from "@/lib/labResultAccess";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cosmoPool } from "@/lib/db";
import { type NextRequest } from "next/server";

const RAPOR_FORMAT_EXPR = "COALESCE(NULLIF(s.RaporFormati, ''), N'Genel')";
const normSql = (expr: string) => `
  UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(${expr}, N'i', N'I'),
    N'Ü', N'U'), N'ü', N'U'), N'İ', N'I'), N'ı', N'I'), N'Ö', N'O'), N'ö', N'O'),
    N'Ç', N'C'), N'ç', N'C'), N'Ğ', N'G'), N'ğ', N'G'))
`;
const bucketSql = (expr: string) => `
  CASE
    WHEN ${normSql(expr)} IN (N'DERMATOLOJI', N'CLAIM') THEN N'CLAIM'
    WHEN ${normSql(expr)} IN (N'UGDR', N'UGD') THEN N'UGDR'
    WHEN ${normSql(expr)} = N'DIGER' THEN N'DIGER'
    ELSE ${normSql(expr)}
  END
`;

const formatListSql = (expr: string) => `CONCAT(N',', REPLACE(${normSql(expr)}, N' ', N''), N',')`;

const formatOverlapSql = (leftExpr: string, rightExpr: string) => {
  const left = formatListSql(leftExpr);
  const right = formatListSql(rightExpr);
  return `(
    (${left} LIKE N'%,GENEL,%'     AND ${right} LIKE N'%,GENEL,%')
    OR (${left} LIKE N'%,CLAIM,%'  AND ${right} LIKE N'%,CLAIM,%')
    OR (${left} LIKE N'%,DERMATOLOJI,%' AND ${right} LIKE N'%,CLAIM,%')
    OR (${left} LIKE N'%,CLAIM,%'  AND ${right} LIKE N'%,DERMATOLOJI,%')
    OR (${left} LIKE N'%,CHALLENGE,%' AND ${right} LIKE N'%,CHALLENGE,%')
    OR (${left} LIKE N'%,STABILITE,%' AND ${right} LIKE N'%,STABILITE,%')
    OR (${left} LIKE N'%,UGDR,%'   AND ${right} LIKE N'%,UGDR,%')
    OR (${left} LIKE N'%,UGD,%'    AND ${right} LIKE N'%,UGDR,%')
    OR (${left} LIKE N'%,UGDR,%'   AND ${right} LIKE N'%,UGD,%')
    OR (${left} LIKE N'%,DIGER,%'  AND ${right} LIKE N'%,DIGER,%')
  )`;
};

const formatSameSql = (leftExpr: string, rightExpr: string) => `
  UPPER(REPLACE(${leftExpr}, N'Ü', N'U')) = UPPER(REPLACE(${rightExpr}, N'Ü', N'U'))
`;

const formatMatchesSql = (leftExpr: string, rightExpr: string) => `
  (${formatSameSql(leftExpr, rightExpr)} OR ${formatOverlapSql(leftExpr, rightExpr)})
`;

// DB NormFmt anahtarını UI normFmt'i ile BİREBİR aynı ASCII forma getir.
// KRİTİK: MySQL bağlantısı utf8mb4_turkish_ci collation kullandığından SQL UPPER('i')
// = 'İ' (noktalı) döner → "Stabilite" DB'de "STABİLİTE" olur. UI ise JS toUpperCase
// ile "STABILITE" (düz I) üretir. Aynı JS normalizasyonunu burada da uygulayarak
// byFormatLab anahtarının UI'nin aradığı anahtarla eşleşmesini garanti ederiz.
function normKey(s: string): string {
  return s
    .replace(/Ü/g, "U").replace(/ü/g, "U")
    .replace(/İ/g, "I").replace(/ı/g, "I")
    .replace(/Ö/g, "O").replace(/ö/g, "O")
    .replace(/Ç/g, "C").replace(/ç/g, "C")
    .replace(/Ş/g, "S").replace(/ş/g, "S")
    .replace(/Ğ/g, "G").replace(/ğ/g, "G")
    .toUpperCase();
}

// GET /api/numune-takip-lab/counts
// Numune Takip ana tabları için kayıt sayıları:
// - kabul: NKR_LabKabul'da olmayan rapor formatları
// - sonuc: phase=lab kayıtlar (Bekliyor + Analiz Devam Ediyor)
// - geri:  phase=returned (Geri Gönderildi)
// - onay:  phase=approval  (Onay Bekleniyor) — Onaylandı/Yayınlandı SAYILMAZ
//
// Her bucket bağımsız try/catch'te — biri patlasa diğerleri yine doğru sayıyı
// döner. Hatalar response.errors içinde + console.error ile loglanır.
export async function GET(request: NextRequest) {
  const workspaceFilter = numuneWorkspaceSql(request);
  const session = await getServerSession(authOptions);
  if (!session) return Response.json({ error: "Yetkisiz" }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const year = Math.max(0, parseInt(sp.get("year") ?? currentLabYear(), 10) || 0);
  const terminDate = (sp.get("terminDate") || "").trim();

  const pool = await cosmoPool.then(p => p, (err) => {
    console.error("counts: cosmoPool bağlanamadı:", err);
    return null;
  });
  if (!pool) {
    return Response.json({ kabul: 0, sonuc: 0, geri: 0, onay: 0, errors: { pool: "cosmoPool bağlantı hatası" } }, { status: 500 });
  }

  // Tablo / kolon varlık kontrolleri — yoksa graceful fallback
  const errors: Record<string, string> = {};
  let hasLabKabul = false, hasRaporOnay = false, hasOverride = false;
  try {
    const tblRes = await pool.request().query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA IN ('dbo','cosmoroot')
         AND TABLE_NAME IN ('NKR_LabKabul', 'NKR_RaporOnay', 'NKR_RaporDurumOverride')`
    );
    // case-insensitive: MySQL lower_case_table_names ayarına bağlı kalmadan eşleşsin
    const tables = new Set<string>(tblRes.recordset.map((r: { TABLE_NAME: string }) => String(r.TABLE_NAME).toLowerCase()));
    hasLabKabul  = tables.has("nkr_labkabul");
    hasRaporOnay = tables.has("nkr_raporonay");
    hasOverride  = tables.has("nkr_rapordurumoverride");
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Hata";
    console.error("counts: tablo varlık kontrolü hata:", e);
    errors.tables = msg;
  }

  let hasKayitTarihi = false, hasSonuc = false;
  try {
    const r = await pool.request().query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_NAME = 'NumuneX1' AND COLUMN_NAME IN ('SonucKayitTarihi','Sonuc')`
    );
    const cols = new Set<string>(r.recordset.map((x: { COLUMN_NAME: string }) => x.COLUMN_NAME));
    hasKayitTarihi = cols.has("SonucKayitTarihi");
    hasSonuc = cols.has("Sonuc");
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Hata";
    console.error("counts: kolon varlık kontrolü hata:", e);
    errors.columns = msg;
  }

  const labFilter = labScopeSql(await getLabScope(session));

  // ── Kabul Bekleyenler ──
  let kabul = 0;
  try {
    const terminalOnayWhere = hasRaporOnay
      ? `AND NOT EXISTS (
           SELECT 1
           FROM NKR_RaporOnay ro
           WHERE ro.NkrID = n.ID
             AND (${formatMatchesSql("ro.RaporFormati", RAPOR_FORMAT_EXPR)} OR ${approvalFormatSql(bucketSql("ro.RaporFormati"))} = ${bucketSql(RAPOR_FORMAT_EXPR)})
             AND ro.Durum IN (N'Onaylandı', N'Onaylandi', N'Yayınlandı', N'Yayinlandi', N'Arşiv', N'Arsiv')
         )`
      : "";
    const sql = hasLabKabul
      ? `SELECT COUNT(*) AS c FROM (
           SELECT DISTINCT n.ID AS NkrID, ${RAPOR_FORMAT_EXPR} AS RaporFormati
           FROM NKR n
           INNER JOIN NumuneX1 x1 ON x1.RaporID = n.ID
           INNER JOIN StokAnalizListesi s ON s.ID = x1.AnalizID
           LEFT JOIN NKR_LabKabul k ON k.NkrID = n.ID AND ${formatMatchesSql("k.RaporFormati", RAPOR_FORMAT_EXPR)}
           WHERE n.Durum = 'Aktif' AND ${workspaceFilter} ${labFilter}
             ${terminalOnayWhere}
             AND (
               k.ID IS NULL
               OR EXISTS (
                 SELECT 1
                 FROM NumuneX1 nx
                 INNER JOIN StokAnalizListesi ns ON ns.ID = nx.AnalizID
                 WHERE nx.RaporID = n.ID
                   AND ${formatMatchesSql("COALESCE(NULLIF(ns.RaporFormati, ''), N'Genel')", RAPOR_FORMAT_EXPR)}
                   AND nx.HizmetDurum IN (N'Yeni', N'YeniAnaliz', N'Yeni Analiz')
               )
             )
         ) t`
      : `SELECT COUNT(*) AS c FROM (
           SELECT DISTINCT n.ID AS NkrID, ${RAPOR_FORMAT_EXPR} AS RaporFormati
           FROM NKR n
           INNER JOIN NumuneX1 x1 ON x1.RaporID = n.ID
           INNER JOIN StokAnalizListesi s ON s.ID = x1.AnalizID
           WHERE n.Durum = 'Aktif' AND ${workspaceFilter} ${labFilter}
             ${terminalOnayWhere}
         ) t`;
    const req = pool.request();
    (req as unknown as { timeout?: number }).timeout = 60000;
    const r = await req.query(sql);
    kabul = Number(r.recordset[0]?.c ?? 0);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Hata";
    console.error("counts.kabul sorgu hatası:", e);
    errors.kabul = msg;
  }

  // ── Sonuç / Geri / Onay (kabul edilmiş kayıtlar için EffectiveDurum) ──
  // EffectiveDurum: NKR_RaporOnay > Override > otomatik (saved sayısına göre).
  // PERFORMANCE: Önceki sürüm her satır için 3 correlated subquery çalıştırıyordu
  // (toplam ~25K subquery × 8K satır). 15s timeout'a takılıyordu. Şimdi:
  //   1) Saved CTE: tek GROUP BY ile per-(NkrID, RaporFormati) saved count
  //   2) AcceptedReports CTE: tek DISTINCT
  //   3) WithStatus: 3 basit LEFT JOIN (her biri 1:1, UNIQUE constraint sayesinde)
  //   4) Final GROUP BY EffDurum
  let sonuc = 0, geri = 0, onay = 0, dailyLab = 0;
  // Sonuç Girişi içindeki format sekmelerine (Genel/Challenge/...) numune sayısı.
  // Anahtar: UPPER(REPLACE(RaporFormati, 'Ü', 'U')) — UI normalize'i ile birebir aynı.
  const byFormatLab: Record<string, number> = {};
  const byGroupLab: Record<string, { total: number; daily: number; byFormat: Record<string, number> }> = {
    "Özel": { total: 0, daily: 0, byFormat: {} },
    "K.D.": { total: 0, daily: 0, byFormat: {} },
    "Belge": { total: 0, daily: 0, byFormat: {} },
  };
  if (hasLabKabul) {
    try {
      const savedWhere = hasKayitTarihi
        ? "x.[SonucKayitTarihi] IS NOT NULL"
        : hasSonuc
        ? "x.Sonuc IS NOT NULL AND x.Sonuc != ''"
        : "1 = 0";

      const req = pool.request().input("year", year);
      // mssql.Request#timeout — bu sorgu özelinde 60s'e çek
      (req as unknown as { timeout?: number }).timeout = 60000;
      if (terminDate) req.input("terminDate", terminDate);

      // Önceki sürüm T-SQL #temp tabloları + IF OBJECT_ID kullanıyordu — MSSQL-only.
      // Production MySQL'de çevrilemiyor → sorgu sessizce patlıyor, tab badge'leri
      // 0 dönüyordu. Şimdi inline CTE'lerle hem MSSQL hem MySQL 8+ uyumlu.
      // Durum ve günlük sayaçlar aynı sorguda hesaplanır.
      const baseWith = `
        WITH Saved AS (
          SELECT x.RaporID AS NkrID, ${RAPOR_FORMAT_EXPR} AS RaporFormati, COUNT(*) AS SavedCount
          FROM NumuneX1 x
          INNER JOIN StokAnalizListesi s ON s.ID = x.AnalizID
          WHERE ${savedWhere} ${labFilter}
          GROUP BY x.RaporID, ${RAPOR_FORMAT_EXPR}
        ),
        Acc AS (
          SELECT n.ID AS NkrID, LTRIM(RTRIM(n.Grup)) AS Grup, ${RAPOR_FORMAT_EXPR} AS RaporFormati,
            ${bucketSql(RAPOR_FORMAT_EXPR)} AS NormFmt,
            MAX(CASE WHEN 1=1 ${labFilter} THEN 1 ELSE 0 END) AS HasLabAccess,
            MAX(CASE WHEN 1=1 ${labFilter} THEN CONVERT(varchar(10), x1.Termin, 23) END) AS LabMaxTermin,
            MAX(CONVERT(varchar(10), x1.Termin, 23)) AS MaxTermin
          FROM NKR n
          INNER JOIN NumuneX1 x1 ON x1.RaporID = n.ID
          INNER JOIN StokAnalizListesi s ON s.ID = x1.AnalizID
          INNER JOIN NKR_LabKabul k ON k.NkrID = n.ID AND ${bucketSql("k.RaporFormati")} = ${bucketSql(RAPOR_FORMAT_EXPR)}
          WHERE n.Durum = 'Aktif' AND ${workspaceFilter} ${labFilter}
          GROUP BY n.ID, LTRIM(RTRIM(n.Grup)), ${RAPOR_FORMAT_EXPR}, ${bucketSql(RAPOR_FORMAT_EXPR)}
        )${hasRaporOnay ? `,
        OS AS (
          SELECT ro.NkrID, ${approvalFormatSql(bucketSql("ro.RaporFormati"))} AS NormFmt,
            MAX(ro.Durum) AS RaporOnayDurum
          FROM NKR_RaporOnay ro
          GROUP BY ro.NkrID, ${approvalFormatSql(bucketSql("ro.RaporFormati"))}
        )` : ``}${hasOverride ? `,
        OV AS (
          SELECT o.NkrID, ${bucketSql("o.RaporFormati")} AS NormFmt,
            MAX(o.Durum) AS OverrideDurum
          FROM NKR_RaporDurumOverride o
          GROUP BY o.NkrID, ${bucketSql("o.RaporFormati")}
        )` : ``},
        WithStatus AS (
          SELECT ar.NkrID, ar.LabMaxTermin, ar.HasLabAccess, ar.Grup, ar.RaporFormati, ar.NormFmt, ar.MaxTermin,
            ${hasRaporOnay ? "os.RaporOnayDurum" : "NULL"} AS RaporOnayDurum,
            ${hasOverride ? "ov.OverrideDurum" : "NULL"}   AS OverrideDurum,
            COALESCE(sv.SavedCount, 0) AS SavedCount
          FROM Acc ar
          ${hasRaporOnay ? `LEFT JOIN OS os ON os.NkrID = ar.NkrID AND os.NormFmt = ar.NormFmt` : ``}
          ${hasOverride ? `LEFT JOIN OV ov ON ov.NkrID = ar.NkrID AND ov.NormFmt = ar.NormFmt` : ``}
          LEFT JOIN Saved sv ON sv.NkrID = ar.NkrID AND sv.RaporFormati = ar.RaporFormati
        ),
        Eff AS (
          SELECT LabMaxTermin, HasLabAccess, Grup, NormFmt, MaxTermin, COALESCE(
            RaporOnayDurum,
            CASE
              WHEN OverrideDurum IN (N'Tamamlandı', N'Tamamlandi') THEN N'Onay Bekleniyor'
              WHEN OverrideDurum = N'Devam Ediyor' THEN N'Analiz Devam Ediyor'
              ELSE OverrideDurum
            END,
            CASE WHEN SavedCount > 0 THEN N'Analiz Devam Ediyor' ELSE N'Bekliyor' END
          ) AS EffDurum
          FROM WithStatus
        )`;

      const yearMatch = `(@year = 0
        OR (EffDurum IN (N'Bekliyor', N'Analiz Devam Ediyor') AND YEAR(CONVERT(date, LabMaxTermin)) = @year)
        OR (EffDurum NOT IN (N'Bekliyor', N'Analiz Devam Ediyor') AND YEAR(CONVERT(date, MaxTermin)) = @year))`;
      const dailyMatch = `HasLabAccess=1 AND EffDurum IN (N'Bekliyor', N'Analiz Devam Ediyor')
        ${terminDate ? "AND CONVERT(date, LabMaxTermin) = CONVERT(date, @terminDate)" : "AND (@year = 0 OR YEAR(CONVERT(date, LabMaxTermin)) = @year)"}`;
      // Compute totals and today's counts from the same status aggregation.
      const effRes = await req.query(`
        ${baseWith}
        SELECT EffDurum, HasLabAccess, Grup, NormFmt,
          SUM(CASE WHEN ${yearMatch} THEN 1 ELSE 0 END) AS c,
          SUM(CASE WHEN ${dailyMatch} THEN 1 ELSE 0 END) AS DailyCount
        FROM Eff
        WHERE ${yearMatch} OR (${dailyMatch})
        GROUP BY EffDurum, HasLabAccess, Grup, NormFmt
      `);

      type Row = { HasLabAccess: number; Grup: string; EffDurum: string; NormFmt: string; c: number | string; DailyCount: number | string };
      const effRows = (effRes.recordset || []) as Array<Row>;
      for (const row of effRows) {
        const c = Number(row.DailyCount ?? 0);
        dailyLab += c;
        if (byGroupLab[row.Grup]) byGroupLab[row.Grup].daily += c;
      }

      const unknown: Array<{ d: string; c: number }> = [];
      for (const row of effRows) {
        const d = String(row.EffDurum || "");
        // UI normFmt ile aynı ASCII anahtar (Türkçe UPPER collation farkını giderir).
        const fmt = normKey(String(row.NormFmt || ""));
        const c = Number(row.c || 0);
        if (d === "Bekliyor" || d === "Analiz Devam Ediyor") {
          if (!Number(row.HasLabAccess)) continue;
          sonuc += c;
          if (byGroupLab[row.Grup]) {
            byGroupLab[row.Grup].total += c;
            byGroupLab[row.Grup].byFormat[fmt] = (byGroupLab[row.Grup].byFormat[fmt] || 0) + c;
          }
          // Sonuç Girişi format sekmesi rozetleri için biriktir
          byFormatLab[fmt] = (byFormatLab[fmt] || 0) + c;
        }
        else if (d === "Geri Gönderildi") geri += c;
        else if (d === "Onay Bekleniyor")  onay += c;
        else if (["Onaylandı", "Onaylandi", "Yayınlandı", "Yayinlandi", "Arşiv", "Arsiv", "Ödeme bekliyor"].includes(d)) { /* terminal / sonuç girişi dışındaki durumlar */ }
        else unknown.push({ d, c });
      }
      if (unknown.length > 0) {
        console.warn("counts: bilinmeyen EffDurum (bucket'a girmedi):", unknown);
        errors.unknownEffDurum = JSON.stringify(unknown);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Hata";
      console.error("counts.sonuc sorgu hatası:", e);
      errors.sonuc = msg;
    }
  }

  const payload: Record<string, unknown> = { kabul, sonuc, geri, onay, byFormatLab, byGroupLab, dailyLab };
  if (Object.keys(errors).length > 0) payload.errors = errors;
  return Response.json(payload);
}
