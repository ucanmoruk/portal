import { projeRoute, readJson } from "@/lib/projeRoute";
import { createBolum, parseId, reorderBolumler } from "@/lib/projeStore";

type Context = { params: Promise<{ id: string }> };

export function POST(request: Request, { params }: Context) {
  return projeRoute(async user => Response.json(
    { data: await createBolum(parseId((await params).id), await readJson(request), user) }, { status: 201 }));
}

/** Bölüm sırasını günceller: { ids: number[] } */
export function PATCH(request: Request, { params }: Context) {
  return projeRoute(async user => {
    await reorderBolumler(parseId((await params).id), (await readJson(request)).ids, user);
    return Response.json({ ok: true });
  });
}
