import { createUrun, listUrunler, saveGorsel, urunGirdiOku } from "@/lib/rootKozUrunStore";
import { hataMesaji, urunKullanici } from "./yetki";

export async function GET(request: Request) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const search = new URL(request.url).searchParams.get("search") || "";
    return Response.json({ urunler: await listUrunler(search) });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Ürünler alınamadı.") }, { status: 500 });
  }
}

/** multipart/form-data: urunAdi, barkod, nominalMiktar, kisaOzellik, anaGorsel (opsiyonel) */
export async function POST(request: Request) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const fd = await request.formData();
    const girdi = urunGirdiOku(Object.fromEntries(fd.entries()));
    const id = await createUrun(girdi, auth.user.userName);
    const file = fd.get("anaGorsel");
    if (file instanceof File && file.size) {
      await saveGorsel(id, "ana", { dosyaAdi: file.name || "ana-gorsel", mimeType: file.type, data: Buffer.from(await file.arrayBuffer()) }, "manuel");
    }
    return Response.json({ id });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Ürün kaydedilemedi.") }, { status: 400 });
  }
}
