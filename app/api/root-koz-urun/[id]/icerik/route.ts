import { saveIcerik } from "@/lib/rootKozUrunStore";
import { UrunIcerik, icerikMetinleri, uyumKontrol } from "@/lib/rootKozUrunIcerik";
import { trendyolConfig } from "@/lib/rootKozTrendyol";
import { trendyolaGonder } from "@/lib/rootKozTrendyolGonder";
import { hataMesaji, idOku, urunKullanici } from "../../yetki";

/** Elle düzenlenen içeriği kaydeder. Body: { icerik, durum: "Taslak" | "Onaylandı", kaynak?: "AI" | "Manuel" } */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const parsed = UrunIcerik.safeParse(body.icerik);
    if (!parsed.success) return Response.json({ error: "İçerik biçimi geçersiz." }, { status: 400 });
    const uyarilar = uyumKontrol(icerikMetinleri(parsed.data));
    const durum = body.durum === "Onaylandı" ? "Onaylandı" : "Taslak";
    // "Yasak" seviyesindeki ifadeler varken onay verilmez; taslak olarak kaydedilebilir.
    if (durum === "Onaylandı" && uyarilar.some(u => u.seviye === "yasak")) {
      return Response.json({ error: "Yönetmeliğe aykırı ifadeler varken içerik onaylanamaz.", uyarilar }, { status: 400 });
    }
    const id = idOku((await params).id);
    await saveIcerik(id, parsed.data, body.kaynak === "AI" ? "AI" : "Manuel", durum);
    // Onaylanan içerik, Trendyol ayarlıysa doğrudan Trendyol onay kuyruğuna gönderilir
    // (daha önce başarıyla gönderilmişse tekrar gönderilmez).
    const trendyol = durum === "Onaylandı" && await trendyolConfig() ? await trendyolaGonder(id).catch(e => ({ gonderildi: false, mesaj: hataMesaji(e, "Trendyol'a gönderilemedi.") })) : null;
    return Response.json({ ok: true, uyarilar, trendyol });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "İçerik kaydedilemedi.") }, { status: 400 });
  }
}
