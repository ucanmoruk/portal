import { z } from "zod";
import { workspaceAccess } from "@/lib/kysWorkspaceAccess";
import { asistanYanitla } from "@/lib/sesliAsistan/diyalog";
import { dokumanSor } from "@/lib/sesliAsistan/dokumanKaynagi";
import { ilkAd } from "@/lib/sesliAsistan/isim";
import { sohbetYaniti } from "@/lib/sesliAsistan/sohbet";
import { AsistanHatasi, asistanStoklari, sesliStokDus, sesliStokGeriAl } from "@/lib/sesliAsistan/stokIslem";

const kimlik = z.number().int().positive();
const sira = z.number().int().nonnegative();
const istekSemasi = z.object({
  ifadeler: z.array(z.string().max(300)).max(5),
  barkod: z.string().regex(/^\d{8,14}$/).optional(),
  istekId: z.string().regex(/^[a-z0-9]{12,40}$/),
  baglam: z.object({
    stokId: kimlik.optional(),
    miktar: z.object({ deger: z.number().nonnegative(), birim: z.string().max(20).optional() }).optional(),
    onay: z.object({ stokId: kimlik, miktar: z.number().positive(), metin: z.string().max(300) }).optional(),
    oneri: kimlik.optional(),
    son: z.object({ hareketId: kimlik, ozet: z.string().max(200) }).optional(),
    geriAlOnay: z.boolean().optional(),
    okuma: z.object({ dokuman: kimlik, kok: sira, bolum: sira, cumle: sira }).optional(),
    secim: z.object({ soru: z.string().max(300), secenekler: z.array(kimlik).max(2) }).optional(),
  }),
  sohbetSuruyor: z.boolean().optional(),
  gecmis: z.array(z.object({ rol: z.enum(["kisi", "robot"]), metin: z.string().max(300) })).max(8).default([]),
});

export async function POST(request: Request) {
  try {
    const yetki = await workspaceAccess("stok-hareketleri");
    if (!yetki) return Response.json({ error: "Oturumun kapanmış. Yeniden giriş yap." }, { status: 401 });
    if (!yetki.edit) return Response.json({ error: "Stok düşme yetkin yok." }, { status: 403 });

    const govde = istekSemasi.safeParse(await request.json().catch(() => null));
    if (!govde.success) return Response.json({ error: "Komut okunamadı." }, { status: 400 });
    const { ifadeler, barkod, istekId, baglam, sohbetSuruyor, gecmis } = govde.data;

    const { user } = yetki;
    const yanit = await asistanYanitla({ ifadeler, barkod, baglam, sohbetSuruyor }, await asistanStoklari(user.firmalar), {
      dus: istek => sesliStokDus({ ...istek, istekId }, user),
      geriAl: hareketId => sesliStokGeriAl(hareketId, user),
      dokuman: istek => dokumanSor(istek, user),
      sohbet: metin => sohbetYaniti({ metin, ad: ilkAd(user.userName), gecmis, kullaniciId: String(user.userId) }),
    });
    return Response.json(yanit);
  } catch (hata) {
    if (hata instanceof AsistanHatasi) return Response.json({ error: hata.message }, { status: 409 });
    console.error("Sesli asistan komutu işlenemedi:", hata);
    return Response.json({ error: "Kayıt sırasında bir sorun oldu." }, { status: 500 });
  }
}
