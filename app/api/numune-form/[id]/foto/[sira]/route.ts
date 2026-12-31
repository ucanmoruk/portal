import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cosmoPool } from "@/lib/db";
import { getNkrEditLock } from "@/lib/nkrEditLock";
import { deleteNumuneFotoEk, readNumuneFotoEk, validFotoSira } from "@/lib/numuneFotoEk";
import { deleteNumunePhoto } from "@/lib/numunePhotoStore";
import { isNeonMigrated } from "@/lib/neonMigrationState";

export const runtime = "nodejs";
const usesBlobStore = async () => await isNeonMigrated() || Boolean(process.env.UGD_POSTGRESS_URL || process.env.UGD_POSTGRES_URL);

async function parse(params: Promise<{ id: string; sira: string }>) {
  const { id, sira } = await params;
  const nkrId = Number.parseInt(id, 10), slot = Number.parseInt(sira, 10);
  return Number.isSafeInteger(nkrId) && nkrId > 0 && validFotoSira(slot) ? { nkrId, slot } : null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; sira: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });
  const parsed = await parse(params);
  if (!parsed) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
  if (parsed.slot === 1) return Response.redirect(new URL(`/api/numune-form/${parsed.nkrId}/foto`, _request.url), 302);
  try {
    const row = await readNumuneFotoEk(parsed.nkrId, parsed.slot);
    if (!row?.FotoData) return Response.json({ error: "Fotoğraf bulunamadı" }, { status: 404 });
    return new Response(new Uint8Array(row.FotoData), { headers: { "Content-Type": row.MimeType || "image/jpeg", "Cache-Control": "private, max-age=3600" } });
  } catch (e) { return Response.json({ error: e instanceof Error ? e.message : "Fotoğraf alınamadı" }, { status: 500 }); }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string; sira: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });
  const parsed = await parse(params);
  if (!parsed) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
  try {
    const pool = await cosmoPool;
    const lock = await getNkrEditLock(pool, parsed.nkrId);
    if (lock.locked) return Response.json({ error: `Bu numune ${lock.raporFormati || "rapor"} formatında ${lock.durum || "onaylı"} olduğu için fotoğraf silinemez. Değişiklik için raporu düzeltmeye açın veya revizyon yapın.`, editLock: lock }, { status: 409 });
    if (parsed.slot === 1) {
      await pool.request().input("id", parsed.nkrId).query("DELETE FROM Fotograf WHERE RaporID = @id");
      if (await usesBlobStore()) await deleteNumunePhoto(parsed.nkrId);
    } else await deleteNumuneFotoEk(parsed.nkrId, parsed.slot);
    return Response.json({ success: true });
  } catch (e) { return Response.json({ error: e instanceof Error ? e.message : "Fotoğraf silinemedi" }, { status: 500 }); }
}
