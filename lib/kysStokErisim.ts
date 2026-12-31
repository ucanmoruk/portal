// Stok kartına yazan uçların ortak yetki denetimi ve hata yanıtı.
import { z } from "zod";
import { getKysStockSource } from "@/lib/kysStockGallery";
import { StokGirdiHatasi } from "@/lib/kysStockSources";
import { workspaceAccess } from "@/lib/kysWorkspaceAccess";
import { getPortalUser, type PortalUser } from "@/lib/portalYetki";

const red = (error: string, status: number) => ({ hata: Response.json({ error }, { status }) });

/** Kartın açıldığı menü: Unique kartları Stok Listesi'nde, Root ve Spektrotek kartları Ürün Listesi'ndedir. */
export const stokMenusu = (kaynak: string) => kaynak === "Unique" ? "stok-listesi" : "urun-listesi";

/** Kullanıcının kartın firmasını görmesini ve menüde düzenleme yetkisi olmasını şart koşar. Menü verilmezse kartınki kullanılır. */
export async function stokYazmaErisimi(kimlik: string, menu?: string): Promise<{ hata: Response } | { id: number; kaynak: string; user: PortalUser }> {
  const user = await getPortalUser();
  if (!user) return red("Oturumunuz kapanmış. Yeniden giriş yapın.", 401);
  const id = Number(kimlik);
  if (!Number.isInteger(id) || id <= 0) return red("Geçersiz stok kimliği", 400);
  const kaynak = await getKysStockSource(id);
  if (!kaynak) return red("Stok kartı bulunamadı", 404);
  if (!user.firmalar.includes(kaynak)) return red("Bu firmanın stok kartı için yetkiniz yok.", 403);
  if (!(await workspaceAccess(menu ?? stokMenusu(kaynak)))?.edit) return red("Bu işlem için düzenleme yetkiniz yok.", 403);
  return { id, kaynak, user };
}

/** Kullanıcının düzeltebileceği hatayı gösterir; diğerlerini (veritabanı vb.) yalnızca sunucu günlüğüne yazar. */
export function stokHataYaniti(hata: unknown, mesaj: string) {
  if (hata instanceof StokGirdiHatasi) return Response.json({ error: hata.message }, { status: 400 });
  console.error(mesaj, hata);
  return Response.json({ error: mesaj }, { status: 500 });
}

/** İsteğe bağlı metin alanı; sınır, veritabanı kolonunun uzunluğunu aşmamalıdır. */
export const metinAlani = (ad: string, sinir: number) =>
  z.string(`${ad} geçersiz.`).trim().max(sinir, `${ad} en fazla ${sinir} karakter olabilir.`).optional();
