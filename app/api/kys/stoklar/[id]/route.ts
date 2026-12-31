import { z } from "zod";
import { normalizeKysProduct } from "@/lib/kysProduct";
import { kysStockSource } from "@/lib/kysStockSources";
import { metinAlani, stokHataYaniti, stokMenusu, stokYazmaErisimi } from "@/lib/kysStokErisim";
import { workspaceAccess } from "@/lib/kysWorkspaceAccess";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getKysStockDetail, updateKysStock } from "@/lib/kysStore";
import { getPortalUser } from "@/lib/portalYetki";

const kartSemasi = z.object({
  kaynak: metinAlani("Kaynak", 40), barkod: metinAlani("Barkod", 80), malzemeTuru: metinAlani("Tür", 60),
  kod: metinAlani("Kod", 80), ad: metinAlani("Ürün adı", 220), name: metinAlani("İngilizce adı", 220),
  casNo: metinAlani("CAS No", 80), ozellik: metinAlani("Özellik", 65535), ambalaj: metinAlani("Ambalaj", 160),
  saklamaKosullari: metinAlani("Saklama koşulları", 220), stokDurumu: metinAlani("Stok durumu", 30), birim: metinAlani("Birim", 40),
  kritikLimit: z.union([z.number(), z.string().max(40, "Kritik limit geçersiz.")], "Kritik limit geçersiz.").optional(),
  urun: z.unknown().optional(),
}, "Stok kartı bilgileri okunamadı.");

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });

  try {
    const { id } = await params;
    const detail = await getKysStockDetail(Number(id));
    if (!detail) return Response.json({ error: "Stok kartı bulunamadı" }, { status: 404 });
    const user = await getPortalUser();
    const firma = detail.stock.kaynak;
    if (!user?.firmalar.includes(firma)) return Response.json({ error: "Bu firmanın stok kartını görüntüleme yetkiniz yok." }, { status: 403 });
    return Response.json(detail);
  } catch (e: unknown) {
    return stokHataYaniti(e, "Stok detayı alınamadı.");
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const erisim = await stokYazmaErisimi((await params).id);
    if ("hata" in erisim) return erisim.hata;
    const { id, kaynak, user } = erisim;
    const istek = kartSemasi.safeParse(await request.json().catch(() => null));
    if (!istek.success) return Response.json({ error: istek.error.issues[0].message }, { status: 400 });
    const body = istek.data;
    const nextFirma = kysStockSource(body.kaynak ?? kaynak);
    // Kart başka firmaya taşınıyorsa hedef firma ve menü için de yetki gerekir.
    if (nextFirma !== kaynak && (!user.firmalar.includes(nextFirma) || !(await workspaceAccess(stokMenusu(nextFirma)))?.edit))
      return Response.json({ error: "Bu firma için stok düzenleme yetkiniz yok." }, { status: 403 });
    const current = await getKysStockDetail(id);
    if (!current) return Response.json({ error: "Stok kartı bulunamadı" }, { status: 404 });
    let urun;
    try { urun = normalizeKysProduct(body.urun ?? current.stock.urun, nextFirma); }
    catch (error) { return Response.json({ error: error instanceof Error ? error.message : "Ürün bilgileri geçersiz." }, { status: 400 }); }
    await updateKysStock(id, { ...body, urun });
    return Response.json({ ok: true });
  } catch (e: unknown) {
    const { errno, number } = Object(e) as { errno?: number; number?: number };
    if ([1062, 2601, 2627].includes(Number(errno ?? number))) return Response.json({ error: "Bu kod başka bir stok kartında kullanılıyor." }, { status: 409 });
    return stokHataYaniti(e, "Stok güncellenemedi.");
  }
}
