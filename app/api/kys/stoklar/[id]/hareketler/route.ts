import { z } from "zod";
import { metinAlani, stokHataYaniti, stokYazmaErisimi } from "@/lib/kysStokErisim";
import { createKysStockMovement, numberValue } from "@/lib/kysStore";

const MIKTAR_HATASI = "Miktar 0'dan büyük bir sayı olmalıdır.";
const tarih = (ad: string) => z.union([z.literal(""), z.iso.date(`${ad} geçersiz.`)], `${ad} geçersiz.`).nullish();
const birimId = (ad: string) => z.int(`${ad} geçersiz.`).positive(`${ad} geçersiz.`).nullish();

const hareketSemasi = z.object({
  hareketTipi: z.enum(["Giriş", "Çıkış", "Aktarma"], "Hareket tipi Giriş, Çıkış veya Aktarma olmalıdır."),
  // Ekranlar miktarı yazıldığı gibi metin olarak gönderir ("2,5"). Kolon DECIMAL(18,4).
  miktar: z.union([z.number(), z.string().max(40, MIKTAR_HATASI)], MIKTAR_HATASI)
    .transform(deger => numberValue(deger, 0))
    .pipe(z.number().min(0.0001, MIKTAR_HATASI).lt(1e14, "Miktar çok büyük.")),
  birim: metinAlani("Birim", 40),
  marka: metinAlani("Marka", 160),
  lot: metinAlani("Lot", 120),
  skt: tarih("Son kullanma tarihi"),
  stokGirisTarihi: tarih("Giriş tarihi"),
  kaynakBirimId: birimId("Kaynak birim"),
  hedefBirimId: birimId("Hedef birim"),
  aciklama: metinAlani("Açıklama", 5000),
}, "Stok hareketi bilgileri okunamadı.");

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const erisim = await stokYazmaErisimi((await params).id, "stok-hareketleri");
    if ("hata" in erisim) return erisim.hata;
    const istek = hareketSemasi.safeParse(await request.json().catch(() => null));
    if (!istek.success) return Response.json({ error: istek.error.issues[0].message }, { status: 400 });
    const hareketId = await createKysStockMovement(erisim.id, {
      ...istek.data,
      kullaniciId: erisim.user.userId || null,
      kullaniciAd: erisim.user.userName,
    });
    return Response.json({ id: hareketId }, { status: 201 });
  } catch (e: unknown) {
    return stokHataYaniti(e, "Stok hareketi kaydedilemedi.");
  }
}
