import { projeRoute } from "@/lib/projeRoute";
import { listGecmis, parseId } from "@/lib/projeStore";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return projeRoute(async () => {
    const q = new URL(request.url).searchParams;
    return Response.json(await listGecmis(parseId((await params).id), {
      kullanici: q.get("kullanici") || "",
      bolumId: Number(q.get("bolum") || 0),
      page: Number(q.get("page") || 1),
      limit: Number(q.get("limit") || 25),
    }));
  });
}
