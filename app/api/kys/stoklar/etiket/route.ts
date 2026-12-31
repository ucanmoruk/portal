import { crmSalesAiConfig } from "@/lib/crmSalesAi";
import { requestCrmOutput } from "@/lib/crmAi";
import { isCrmSameOrigin } from "@/lib/crmOrigin";
import { validateStockPhoto } from "@/lib/kysStockGallery";
import { workspaceAccess } from "@/lib/kysWorkspaceAccess";
import { EtiketCiktisi, etiketiDuzenle, etiketTalimati } from "@/lib/urunEtiket";
import { etiketEslesmeleri, kayitliUrunler, seriNoGecmisi, urunFirmalari } from "@/lib/urunEtiketKayit";

export const maxDuration = 100;

/** Her okuma ücretli bir yapay zekâ isteğidir: kişi başına aynı anda tek okuma yapılır. */
const okuyanlar = new Set<string>();

/** Etiket fotoğrafını okur, kayıtlı ürünlerle eşleştirir. Hiçbir şey kaydetmez. */
export async function POST(request: Request) {
  const yetki = await workspaceAccess("urun-listesi");
  if (!yetki) return Response.json({ error: "Oturumunuz kapanmış. Yeniden giriş yapın." }, { status: 401 });
  const firmalar = urunFirmalari(yetki.user.firmalar);
  if (!yetki.edit || !firmalar.length) return Response.json({ error: "Ürün ekleme yetkiniz yok." }, { status: 403 });
  if (!isCrmSameOrigin(request)) return Response.json({ error: "Geçersiz kaynak." }, { status: 403 });
  const { userId } = yetki.user;
  if (okuyanlar.has(userId)) return Response.json({ error: "Önceki etiket hâlâ okunuyor. Birkaç saniye sonra tekrar deneyin." }, { status: 429 });
  okuyanlar.add(userId);
  try { return await oku(request, firmalar); } finally { okuyanlar.delete(userId); }
}

async function oku(request: Request, firmalar: string[]) {
  const form = await request.formData().catch(() => null);
  const dosya = form?.get("file");
  if (!(dosya instanceof File)) return Response.json({ error: "Etiket fotoğrafı bulunamadı." }, { status: 400 });
  if (dosya.size > 5 * 1024 * 1024) return Response.json({ error: "Etiket fotoğrafı en fazla 5 MB olabilir." }, { status: 400 });
  const data = Buffer.from(await dosya.arrayBuffer());
  try { validateStockPhoto(data, dosya.type); }
  catch (hata) { return Response.json({ error: (hata as Error).message }, { status: 400 }); }
  const cihazBarkodlari = form!.getAll("barkod").filter((b): b is string => typeof b === "string" && b.length <= 80).slice(0, 5);

  try {
    const urunler = await kayitliUrunler();
    const kategoriler = [...new Set(urunler.filter(u => firmalar.includes(u.kaynak)).map(u => u.kategori).filter(Boolean))].slice(0, 40);
    const cikti = await requestCrmOutput(await crmSalesAiConfig(), etiketTalimati(kategoriler),
      [{ role: "user", content: "Bu ürün etiketini oku.", images: [{ mimeType: dosya.type, data }] }], EtiketCiktisi,
      // Pencere kapatılırsa ücretli istek de durur.
      (adres, ayar) => fetch(adres, { ...ayar, signal: AbortSignal.any([request.signal, ...(ayar?.signal ? [ayar.signal] : [])]) }));
    if (!cikti.etiketVar) return Response.json({ error: "Fotoğrafta okunabilir bir etiket bulamadım. Etikete yaklaşıp yeniden çekin." }, { status: 422 });
    const etiket = etiketiDuzenle(cikti, cihazBarkodlari);
    const eslesmeler = await etiketEslesmeleri(urunler, etiket, firmalar);
    const seriNoTarihi = await seriNoGecmisi(etiket.seriNo, eslesmeler.map(e => e.id));
    return Response.json({ etiket, eslesmeler, seriNoTarihi, kategoriler });
  } catch (hata) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error("Ürün etiketi okunamadı:", hata);
    return Response.json({ error: "Etiket şu an okunamadı. Tekrar deneyin veya bilgileri elle girin." }, { status: 502 });
  }
}
