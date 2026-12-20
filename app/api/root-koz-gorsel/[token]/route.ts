import { getGorsel, isGorselTuru } from "@/lib/rootKozUrunStore";
import { gorselTokenCoz } from "@/lib/rootKozTrendyol";

// Oturumsuz, herkese açık görsel: Trendyol ürün görsellerini HTTPS adresinden indirir.
// Adres HMAC ile imzalıdır (NEXTAUTH_SECRET); tahmin edilemez, yalnızca imzalı ürün/görsel döner.
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = gorselTokenCoz(token.replace(/\.(jpe?g|png|webp)$/i, ""));
  if (!t || !isGorselTuru(t.tur)) return new Response("Bulunamadı", { status: 404 });
  try {
    const g = await getGorsel(t.urunId, t.tur);
    if (!g) return new Response("Bulunamadı", { status: 404 });
    return new Response(new Uint8Array(g.data), { headers: { "Content-Type": g.mimeType, "Cache-Control": "public, max-age=3600" } });
  } catch {
    return new Response("Görsel alınamadı", { status: 500 });
  }
}
