import { projeRoute } from "@/lib/projeRoute";
import { getSurum, parseId, restoreSurum } from "@/lib/projeStore";

type Context = { params: Promise<{ id: string; gecmisId: string }> };

export function GET(_request: Request, { params }: Context) {
  return projeRoute(async () => {
    const { id, gecmisId } = await params;
    return Response.json(await getSurum(parseId(id), parseId(gecmisId)));
  });
}

/** Bölümü bu kayıttaki sürüme geri döndürür. */
export function POST(_request: Request, { params }: Context) {
  return projeRoute(async user => {
    const { id, gecmisId } = await params;
    return Response.json({ data: await restoreSurum(parseId(id), parseId(gecmisId), user) });
  });
}
