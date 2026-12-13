import { getPortalUser } from "@/lib/portalYetki";
import { ensureKysIletisimSchema } from "@/lib/kysIletisimStore";
import { readMessageFile } from "@/lib/kysMessageFiles";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getPortalUser();
  if (!user) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });
  if (!user.isAdmin && !user.can("laboratuvar.kys") && !user.can("laboratuvar.kys.iletisim") && !user.keys.some(key => key.startsWith("laboratuvar.kys."))) return Response.json({ error: "Erişim yetkiniz yok." }, { status: 403 });
  await ensureKysIletisimSchema();
  const file = await readMessageFile((await params).id, user.userId);
  if (!file) return Response.json({ error: "Dosya bulunamadı." }, { status: 404 });
  return new Response(new Uint8Array(file.data), { headers: {
    "Content-Type": file.mime,
    "Content-Disposition": `attachment; filename="attachment"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/'/g, "%27")}`,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
