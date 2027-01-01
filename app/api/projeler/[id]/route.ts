import { projeRoute, readJson } from "@/lib/projeRoute";
import { deleteProje, getProje, parseId, updateProje } from "@/lib/projeStore";

type Context = { params: Promise<{ id: string }> };

export function GET(_request: Request, { params }: Context) {
  return projeRoute(async () => Response.json({ data: await getProje(parseId((await params).id)) }));
}

export function PUT(request: Request, { params }: Context) {
  return projeRoute(async user => {
    await updateProje(parseId((await params).id), await readJson(request), user);
    return Response.json({ ok: true });
  });
}

export function DELETE(_request: Request, { params }: Context) {
  return projeRoute(async () => {
    await deleteProje(parseId((await params).id));
    return Response.json({ ok: true });
  });
}
