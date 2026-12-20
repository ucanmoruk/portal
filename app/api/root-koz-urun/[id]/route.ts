import { deleteUrun, getUrun, updateUrun, urunGirdiOku } from "@/lib/rootKozUrunStore";
import { hataMesaji, idOku, urunKullanici } from "../yetki";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const urun = await getUrun(idOku((await params).id));
    if (!urun) return Response.json({ error: "Ürün bulunamadı." }, { status: 404 });
    return Response.json({ urun });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Ürün alınamadı.") }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    await updateUrun(idOku((await params).id), urunGirdiOku(await request.json()));
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Ürün güncellenemedi.") }, { status: 400 });
  }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    await deleteUrun(idOku((await params).id));
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Ürün silinemedi.") }, { status: 500 });
  }
}
