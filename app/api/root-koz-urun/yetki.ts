import { getPortalUser } from "@/lib/portalYetki";

export const URUN_LISTESI_KEY = "laboratuvar.root-kozmetik.urun-listesi";

/** Root Kozmetik → Ürün Listesi yetkisi: sayfa anahtarı veya Root Kozmetik grubu. */
export async function urunKullanici() {
  const user = await getPortalUser();
  if (!user) return { error: Response.json({ error: "Yetkisiz erişim" }, { status: 401 }) } as const;
  if (!user.can(URUN_LISTESI_KEY) && !user.can("laboratuvar.root-kozmetik")) {
    return { error: Response.json({ error: "Bu sayfa için yetkiniz yok." }, { status: 403 }) } as const;
  }
  return { user } as const;
}

export const hataMesaji = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
export const idOku = (raw: string) => { const id = Number(raw); return Number.isInteger(id) && id > 0 ? id : 0; };
