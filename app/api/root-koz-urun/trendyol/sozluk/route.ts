import { adresler, kargoFirmalari, kategoriAra, kategoriOzellikleri, markaAra, trendyolConfig } from "@/lib/rootKozTrendyol";
import { hataMesaji, urunKullanici } from "../../yetki";

export const dynamic = "force-dynamic";

/** ?tip=marka&q= · ?tip=kategori&q= · ?tip=ozellik&id= · ?tip=sabitler (kargo + adresler) */
export async function GET(request: Request) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  const c = await trendyolConfig();
  if (!c) return Response.json({ error: "Trendyol API ayarları yapılmadı." }, { status: 400 });
  const p = new URL(request.url).searchParams;
  const q = (p.get("q") || "").slice(0, 100);
  try {
    switch (p.get("tip")) {
      case "marka": return Response.json({ sonuc: q.trim().length >= 2 ? await markaAra(c, q) : [] });
      case "kategori": return Response.json({ sonuc: await kategoriAra(c, q) });
      case "ozellik": {
        const id = Number(p.get("id"));
        if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Geçersiz kategori." }, { status: 400 });
        return Response.json({ sonuc: await kategoriOzellikleri(c, id) });
      }
      case "sabitler": {
        const [kargo, adres] = await Promise.all([kargoFirmalari(c).catch(() => []), adresler(c).catch(() => [])]);
        return Response.json({ kargo, adres });
      }
      default: return Response.json({ error: "Geçersiz istek." }, { status: 400 });
    }
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Trendyol'dan veri alınamadı.") }, { status: 502 });
  }
}
