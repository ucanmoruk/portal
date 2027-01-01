import { getPortalUser, type PortalUser } from "@/lib/portalYetki";
import { ProjeError } from "@/lib/projeStore";
import { PROJE_MENU_KEY } from "@/lib/projeTypes";

/** Projeler API'lerinin ortak oturum, yetki ve hata kontrolü. */
export async function projeRoute(run: (user: PortalUser) => Promise<Response>): Promise<Response> {
  const user = await getPortalUser();
  if (!user) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });
  if (!user.can(PROJE_MENU_KEY)) return Response.json({ error: "Projeler bölümüne erişim yetkiniz yok." }, { status: 403 });
  try {
    return await run(user);
  } catch (error) {
    if (error instanceof ProjeError) return Response.json({ error: error.message }, { status: error.status });
    console.error("[projeler]", error);
    return Response.json({ error: "İşlem tamamlanamadı. Lütfen tekrar deneyin." }, { status: 500 });
  }
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ProjeError("Geçersiz istek.");
  return body as Record<string, unknown>;
}
