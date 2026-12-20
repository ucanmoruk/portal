import { z } from "zod";
import { saveTrendyolConfig, trendyolConfig } from "@/lib/rootKozTrendyol";
import { getAllSettings } from "@/lib/settings";
import { isCrmSameOrigin } from "@/lib/crmOrigin";
import { hataMesaji, urunKullanici } from "../../yetki";

export const dynamic = "force-dynamic";

/** Herkes: ayarlı mı? Yönetici: Satıcı ID ve ortam da görünür. Anahtarlar hiçbir zaman dönmez. */
export async function GET() {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  try {
    const c = await trendyolConfig();
    const s = auth.user.isAdmin ? await getAllSettings().catch(() => ({} as Record<string, string>)) : {};
    return Response.json({
      ayarli: Boolean(c), ortam: c?.ortam || "prod", admin: auth.user.isAdmin,
      sellerId: auth.user.isAdmin ? (s.TRENDYOL_SELLER_ID || process.env.TRENDYOL_SELLER_ID || "") : undefined,
      anahtarVar: auth.user.isAdmin ? Boolean(s.TRENDYOL_API_KEY || process.env.TRENDYOL_API_KEY) : undefined,
    });
  } catch (e) {
    return Response.json({ error: hataMesaji(e, "Trendyol ayarları okunamadı.") }, { status: 500 });
  }
}

const Ayar = z.object({
  sellerId: z.string().trim().regex(/^\d{1,20}$/, "Satıcı ID yalnızca rakam olmalı."),
  apiKey: z.string().trim().max(200).regex(/^\S*$/).optional().default(""),
  apiSecret: z.string().trim().max(200).regex(/^\S*$/).optional().default(""),
  ortam: z.enum(["prod", "stage"]),
}).strict();

export async function POST(request: Request) {
  const auth = await urunKullanici();
  if (auth.error) return auth.error;
  if (!auth.user.isAdmin) return Response.json({ error: "Yönetici yetkisi gerekir." }, { status: 403 });
  if (!isCrmSameOrigin(request)) return Response.json({ error: "Geçersiz kaynak." }, { status: 403 });
  try {
    const body = Ayar.parse(await request.json());
    await saveTrendyolConfig(body);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e instanceof z.ZodError ? e.issues[0]?.message || "Ayarları kontrol edin." : hataMesaji(e, "Ayarlar kaydedilemedi.") }, { status: 400 });
  }
}
