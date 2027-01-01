import { projeRoute, readJson } from "@/lib/projeRoute";
import { createProje, listProjeler } from "@/lib/projeStore";

export function GET(request: Request) {
  return projeRoute(async () => {
    const q = new URL(request.url).searchParams;
    return Response.json(await listProjeler({
      search: q.get("search") || "",
      durum: q.get("durum") || "",
      kategori: q.get("kategori") || "",
      baslangic: q.get("baslangic") || "",
      bitis: q.get("bitis") || "",
      sort: q.get("sort") || "",
      page: Number(q.get("page") || 1),
      limit: Number(q.get("limit") || 25),
    }));
  });
}

export function POST(request: Request) {
  return projeRoute(async user => Response.json(await createProje(await readJson(request), user), { status: 201 }));
}
