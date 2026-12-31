import { addKysStockPhoto } from "@/lib/kysStockGallery";
import { stokHataYaniti, stokYazmaErisimi } from "@/lib/kysStokErisim";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const erisim = await stokYazmaErisimi((await params).id);
    if ("hata" in erisim) return erisim.hata;
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) return Response.json({ error: "Görsel dosyası zorunludur." }, { status: 400 });
    if (file.size > 5 * 1024 * 1024) return Response.json({ error: "Görsel en fazla 5 MB olabilir." }, { status: 400 });
    const photoId = await addKysStockPhoto(erisim.id, { fileName: file.name, mimeType: file.type, data: Buffer.from(await file.arrayBuffer()) });
    return Response.json({ id: photoId }, { status: 201 });
  } catch (error) {
    return stokHataYaniti(error, "Görsel yüklenemedi.");
  }
}
