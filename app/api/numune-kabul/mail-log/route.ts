import { cosmoPool } from "@/lib/db";
import { getPortalUser } from "@/lib/portalYetki";
import { numuneWorkspaceSql } from "@/lib/numuneWorkspace";
import { ensureKabulMailLogTable } from "@/lib/numuneKabulMailLog";

export const runtime = "nodejs";
export async function GET(request: Request) {
  const user = await getPortalUser();
  if (!user) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });
  if (!user.can("laboratuvar.numune-takip")) return Response.json({ error: "Bu işlem için yetkiniz yok." }, { status: 403 });
  try {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(10, Number.parseInt(searchParams.get("limit") || "25", 10) || 25));
    const search = (searchParams.get("search") || "").trim().slice(0, 100);
    const status = (searchParams.get("status") || "").trim();
    const pool = await cosmoPool;
    await ensureKabulMailLogTable(pool);
    const filter = `WHERE EXISTS (SELECT 1 FROM NKR n WHERE n.ID = NKR_KabulMailLog.NkrID AND ${numuneWorkspaceSql(request)})
      AND (@search = '' OR EvrakNo LIKE @like OR FirmaAdi LIKE @like OR Alicilar LIKE @like OR NumuneAdlari LIKE @like)
      AND (@status = '' OR Durum = @status)`;
    const bind = (r: ReturnType<typeof pool.request>) => r.input("search", search).input("like", `%${search}%`).input("status", status);
    const [count, rows] = await Promise.all([
      bind(pool.request()).query(`SELECT COUNT(*) AS Total FROM NKR_KabulMailLog ${filter}`),
      bind(pool.request()).input("offset", (page - 1) * limit).input("limit", limit).query(`
        SELECT LogID, NkrID, EvrakNo, FirmaAdi, NumuneAdlari, Alicilar, Konu, Gonderen, GonderenKullanici, GonderimTarihi, Durum, Aciklama
        FROM NKR_KabulMailLog ${filter} ORDER BY ID DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`),
    ]);
    const total = Number(count.recordset?.[0]?.Total || 0);
    return Response.json({ data: rows.recordset || [], total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
  } catch (e) {
    console.error("[numune-kabul mail-log]", e);
    return Response.json({ error: "Mail logları yüklenemedi." }, { status: 500 });
  }
}
