import { getUrun, saveTrendyol } from "@/lib/rootKozUrunStore";
import { trendyolOku } from "@/lib/rootKozUrunTrendyolVeri";
import { trendyolDurumYenile, trendyolOnKontrol, trendyolaGonder } from "@/lib/rootKozTrendyolGonder";
import { hataMesaji, idOku, urunKullanici } from "../../yetki";

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

/** Trendyol bilgileri + ön kontrol (eksikler). ?yenile=1 → gönderim durumunu Trendyol'dan günceller. */
export async function GET(request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const id = idOku((await params).id);
    if (new URL(request.url).searchParams.get("yenile") === "1") await trendyolDurumYenile(id);
    const urun = await getUrun(id);
    if (!urun) return Response.json({ error: "Ürün bulunamadı." }, { status: 404 });
    return Response.json({ veri: urun.trendyol, kontrol: await trendyolOnKontrol(id) });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Trendyol bilgileri alınamadı.") }, { status: 500 });
  }
}

/** Trendyol bilgilerini kaydeder (gönderim durumu korunur). */
export async function PUT(request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const id = idOku((await params).id);
    const urun = await getUrun(id);
    if (!urun) return Response.json({ error: "Ürün bulunamadı." }, { status: 404 });
    const veri = { ...trendyolOku((await request.json()).veri), gonderim: urun.trendyol.gonderim };
    await saveTrendyol(id, veri);
    return Response.json({ veri, kontrol: await trendyolOnKontrol(id) });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Trendyol bilgileri kaydedilemedi.") }, { status: 400 });
  }
}

/** Elle gönderim / tekrar gönderim (hata veya red sonrası). Body: { zorla?: boolean } */
export async function POST(request: Request, { params }: Ctx) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const body = await request.json().catch(() => ({}));
    const sonuc = await trendyolaGonder(idOku((await params).id), body?.zorla === true);
    return Response.json(sonuc, { status: sonuc.gonderildi ? 200 : 400 });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Trendyol'a gönderilemedi.") }, { status: 502 });
  }
}
