import { deleteGorsel, getGorsel, isGorselTuru, saveGorsel } from "@/lib/rootKozUrunStore";
import { hataMesaji, idOku, urunKullanici } from "../../../yetki";

type Ctx = { params: Promise<{ id: string; tur: string }> };

async function hedef(params: Ctx["params"]) {
  const { id, tur } = await params;
  return isGorselTuru(tur) ? { id: idOku(id), tur } : null;
}

export async function GET(_request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  const h = await hedef(params);
  if (!h) return Response.json({ error: "Geçersiz görsel türü." }, { status: 400 });
  try {
    const g = await getGorsel(h.id, h.tur);
    if (!g) return Response.json({ error: "Görsel bulunamadı." }, { status: 404 });
    return new Response(new Uint8Array(g.data), {
      headers: {
        "Content-Type": g.mimeType,
        "Content-Disposition": `inline; filename="${encodeURIComponent(g.dosyaAdi)}"`,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Görsel alınamadı.") }, { status: 500 });
  }
}

/** multipart/form-data: file, kaynak ("sablon" | "manuel") */
export async function POST(request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  const h = await hedef(params);
  if (!h) return Response.json({ error: "Geçersiz görsel türü." }, { status: 400 });
  try {
    const fd = await request.formData();
    const file = fd.get("file");
    if (!(file instanceof File) || !file.size) return Response.json({ error: "Görsel dosyası zorunludur." }, { status: 400 });
    const kaynak = fd.get("kaynak") === "sablon" ? "sablon" : "manuel";
    await saveGorsel(h.id, h.tur, { dosyaAdi: file.name || `${h.tur}.png`, mimeType: file.type, data: Buffer.from(await file.arrayBuffer()) }, kaynak);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Görsel kaydedilemedi.") }, { status: 400 });
  }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  const h = await hedef(params);
  if (!h) return Response.json({ error: "Geçersiz görsel türü." }, { status: 400 });
  try {
    await deleteGorsel(h.id, h.tur);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Görsel silinemedi.") }, { status: 500 });
  }
}
