import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cosmoPool } from "@/lib/db";

export async function GET(request: Request) {
  if (!await getServerSession(authOptions)) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const firmaId = Number(params.get("firmaId"));
  if (!Number.isSafeInteger(firmaId) || firmaId <= 0) return Response.json({ error: "Firma seçin." }, { status: 400 });
  try {
    const pool = await cosmoPool;
    const result = await pool.request().input("firmaId", firmaId)
      .input("q", `%${(params.get("search") || "").trim().slice(0, 200)}%`)
      .query(`SELECT TOP 50 ID, Numune_Adi AS Ad, RaporNo, Barkod
        FROM NKR WHERE Firma_ID = @firmaId AND Durum = 'Aktif'
        AND (Numune_Adi LIKE @q OR CAST(RaporNo AS NVARCHAR(100)) LIKE @q OR Barkod LIKE @q)
        ORDER BY ID DESC`);
    return Response.json({ data: result.recordset });
  } catch {
    return Response.json({ error: "Ürünler alınamadı." }, { status: 500 });
  }
}
