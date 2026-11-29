import { cosmoPool } from "@/lib/db";
import { getPortalUser } from "@/lib/portalYetki";

export const runtime = "nodejs";
const MAX_ROWS = 5000;

/** GET /api/teklif-analiz?search=&durum=&tumRev=1 — tekliflerdeki tüm hizmet satırları (aktif teklifler). */
export async function GET(request: Request) {
  const user = await getPortalUser();
  if (!user) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });
  if (!user.can("musteriler.teklif-analiz-listesi") && !user.can("musteriler.teklif-listesi")) return Response.json({ error: "Bu sayfa için yetkiniz yok." }, { status: 403 });
  try {
    const { searchParams } = new URL(request.url);
    const terms = (searchParams.get("search") || "").trim().slice(0, 200).split(/\s+/).filter(Boolean).slice(0, 6);
    const durum = (searchParams.get("durum") || "").trim();
    const tumRev = searchParams.get("tumRev") === "1";
    const pool = await cosmoPool;
    const req = pool.request().input("durum", durum).input("tumRev", tumRev ? 1 : 0);
    const termSql = terms.map((term, i) => {
      req.input(`t${i}`, `%${term}%`);
      return `AND (k.HizmetAdi LIKE @t${i} OR k.Metot LIKE @t${i} OR m.Firma_Adi LIKE @t${i} OR k.PaketAdi LIKE @t${i} OR CAST(t.TeklifNo AS NVARCHAR(30)) LIKE @t${i} OR t.DisTeklifKodu LIKE @t${i})`;
    }).join("\n");
    const rows = (await req.query(`
      SELECT TOP ${MAX_ROWS + 1}
        k.ID AS KalemID, k.TeklifID, k.HizmetID, k.HizmetAdi, k.Metot, k.Akreditasyon, k.Fiyat, k.Adet, k.Iskonto, k.ParaBirimi, k.PaketAdi,
        t.TeklifNo, t.DisTeklifKodu, t.RevNo, CONVERT(varchar(10), t.Tarih, 23) AS Tarih, t.MusteriID,
        ISNULL(t.GenelIskonto, 0) AS GenelIskonto, ISNULL(t.TeklifDurum, N'Taslak') AS TeklifDurum,
        ISNULL(m.Firma_Adi, N'') AS Firma
      FROM TeklifKalem k
      INNER JOIN TeklifBaslik t ON t.ID = k.TeklifID
      LEFT JOIN Firma m ON m.ID = t.MusteriID
      WHERE t.Durum = 'Aktif'
        AND (@durum = '' OR ISNULL(t.TeklifDurum, N'Taslak') = @durum)
        AND (@tumRev = 1 OR t.RevNo = (SELECT MAX(t2.RevNo) FROM TeklifBaslik t2 WHERE t2.TeklifNo = t.TeklifNo AND t2.Durum = 'Aktif'))
        ${termSql}
      ORDER BY t.Tarih DESC, t.ID DESC, k.ID`)).recordset as Record<string, unknown>[];
    const truncated = rows.length > MAX_ROWS;
    const data = (truncated ? rows.slice(0, MAX_ROWS) : rows).map(r => ({
      ...r, Fiyat: Number(r.Fiyat) || 0, Adet: Number(r.Adet) || 1, Iskonto: Number(r.Iskonto) || 0, GenelIskonto: Number(r.GenelIskonto) || 0,
      ParaBirimi: String(r.ParaBirimi || "TRY"),
    }));
    return Response.json({ data, truncated });
  } catch (e) {
    console.error("[teklif-analiz]", e);
    return Response.json({ error: "Teklif hizmetleri yüklenemedi." }, { status: 500 });
  }
}
