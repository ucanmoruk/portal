import { projeRoute } from "@/lib/projeRoute";
import { parseId, ProjeError, saveGorsel } from "@/lib/projeStore";

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return projeRoute(async () => {
    const form = await request.formData().catch(() => { throw new ProjeError("Geçersiz görsel isteği."); });
    return Response.json(await saveGorsel(parseId((await params).id), form.get("file")), { status: 201 });
  });
}
