import { getUrun, icindekilerOku, saveIcindekiler } from "@/lib/rootKozUrunStore";
import { icindekilerAnaliz } from "@/lib/rootKozUrunIcindekiler";
import { hataMesaji, idOku, urunKullanici } from "../../yetki";

type Ctx = { params: Promise<{ id: string }> };

/** Kayıtlı içindekiler + CosIng / yönetmelik analizi */
export async function GET(_request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const urun = await getUrun(idOku((await params).id));
    if (!urun) return Response.json({ error: "Ürün bulunamadı." }, { status: 404 });
    return Response.json({ analiz: await icindekilerAnaliz(urun.icindekiler) });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "İçindekiler kontrol edilemedi.") }, { status: 500 });
  }
}

/** Body: { satirlar: [{ inci, miktar }] } — kaydeder ve analizi döner */
export async function PUT(request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const id = idOku((await params).id);
    const satirlar = icindekilerOku((await request.json()).satirlar);
    await saveIcindekiler(id, satirlar);
    return Response.json({ analiz: await icindekilerAnaliz(satirlar) });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "İçindekiler kaydedilemedi.") }, { status: 400 });
  }
}
