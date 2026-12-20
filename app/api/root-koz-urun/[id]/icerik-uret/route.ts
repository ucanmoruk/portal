import { requestCrmOutput } from "@/lib/crmAi";
import { crmSalesAiConfig } from "@/lib/crmSalesAi";
import { getUrun, saveIcerik } from "@/lib/rootKozUrunStore";
import { icindekilerAnaliz } from "@/lib/rootKozUrunIcindekiler";
import { ICERIK_SISTEM_TALIMATI, UrunIcerik, icerikKullaniciMesaji, icerikMetinleri, uyumKontrol } from "@/lib/rootKozUrunIcerik";
import { hataMesaji, idOku, urunKullanici } from "../../yetki";

/** Ürün bilgilerinden AI ile pazar yeri + sosyal medya metni üretir ve taslak olarak kaydeder. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const id = idOku((await params).id);
    const urun = await getUrun(id);
    if (!urun) return Response.json({ error: "Ürün bulunamadı." }, { status: 404 });
    const config = await crmSalesAiConfig();
    // Formül varsa INCI adları ve CosIng fonksiyonları da verilir (miktara göre azalan sırada)
    const analiz = (await icindekilerAnaliz(urun.icindekiler))
      .map((a, i) => ({ ...a, i }))
      .sort((a, b) => (b.miktar ?? -1) - (a.miktar ?? -1) || a.i - b.i)
      .map(a => ({ inci: a.inciAdi, fonksiyonlar: a.fonksiyonlar }));
    const icerik = await requestCrmOutput(config, ICERIK_SISTEM_TALIMATI, [{ role: "user", content: icerikKullaniciMesaji(urun, analiz) }], UrunIcerik);
    await saveIcerik(id, icerik, "AI", "Taslak");
    return Response.json({ icerik, uyarilar: uyumKontrol(icerikMetinleri(icerik)) });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "İçerik üretilemedi.") }, { status: 502 });
  }
}
