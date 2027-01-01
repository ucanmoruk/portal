import { projeRoute, readJson } from "@/lib/projeRoute";
import { deleteBolum, parseId, updateBolum } from "@/lib/projeStore";

type Context = { params: Promise<{ id: string; bolumId: string }> };

export function PUT(request: Request, { params }: Context) {
  return projeRoute(async user => {
    const { id, bolumId } = await params;
    return Response.json({ data: await updateBolum(parseId(id), parseId(bolumId), await readJson(request), user) });
  });
}

export function DELETE(_request: Request, { params }: Context) {
  return projeRoute(async user => {
    const { id, bolumId } = await params;
    await deleteBolum(parseId(id), parseId(bolumId), user);
    return Response.json({ ok: true });
  });
}
