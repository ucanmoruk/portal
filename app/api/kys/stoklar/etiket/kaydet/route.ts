import { isCrmSameOrigin } from "@/lib/crmOrigin";
import { workspaceAccess } from "@/lib/kysWorkspaceAccess";
import { etiketEslesmeleri, kayitliUrunler, UrunKayitHatasi, UrunKayitIstegi, urunFirmalari, urunKaydet } from "@/lib/urunEtiketKayit";

/** Kullanıcının onayladığı bilgilerle stok girişi yapar ya da yeni ürün kartı açar. */
export async function POST(request: Request) {
  const yetki = await workspaceAccess("urun-listesi");
  if (!yetki) return Response.json({ error: "Oturumunuz kapanmış. Yeniden giriş yapın." }, { status: 401 });
  if (!yetki.edit) return Response.json({ error: "Ürün ekleme yetkiniz yok." }, { status: 403 });
  if (!isCrmSameOrigin(request)) return Response.json({ error: "Geçersiz kaynak." }, { status: 403 });

  const istek = UrunKayitIstegi.safeParse(await request.json().catch(() => null));
  if (!istek.success) return Response.json({ error: istek.error.issues.find(i => i.code === "custom")?.message ?? "Ürün kodu, ürün adı ve miktarı kontrol edin." }, { status: 400 });
  const firmalar = urunFirmalari(yetki.user.firmalar), { kart } = istek.data;
  try {
    return Response.json(await urunKaydet(istek.data, { ...yetki.user, firmalar }));
  } catch (hata) {
    if (hata instanceof UrunKayitHatasi) {
      // Kod ya da barkod kayıtlıysa kart da gönderilir ki kullanıcı onu seçip devam edebilsin.
      const eslesmeler = hata.kayitli && kart ? await kayitliUrunler().then(u => etiketEslesmeleri(u, kart, firmalar)).catch(() => []) : [];
      return Response.json({ error: hata.message, eslesmeler }, { status: 409 });
    }
    console.error("Etiketten ürün kaydedilemedi:", hata);
    return Response.json({ error: "Ürün kaydedilemedi. Tekrar deneyin." }, { status: 500 });
  }
}
