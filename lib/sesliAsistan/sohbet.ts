// Robotun sohbeti. Yalnızca söz üretir: stok işlevlerine erişimi yoktur, "düştüm" gibi
// yapmadığı bir işi yapmış gibi söylerse sözü değiştirilir.
import { z } from "zod";
import type { Duygu } from "./diyalog";
import { hazirSoz } from "./hazirSohbet";
import { ASISTAN_ADI } from "./isim";
import { katla } from "./komut";
import { sesliMetin, yapayZekayaSor, type Baglanti } from "./yapayZeka";

export type SohbetSatiri = { rol: "kisi" | "robot"; metin: string };
type Istek = { metin: string; ad: string; gecmis: SohbetSatiri[]; kullaniciId: string };

const AZAMI_UZUNLUK = 300;
const SURE_MS = 8_000;
const Cevap = z.object({ yanit: z.string(), duygu: z.enum(["notr", "mutlu", "soru", "uzgun"]) });

const kurallar = (ad: string) => `Sen ${ASISTAN_ADI}'sun: bir analiz laboratuvarının portalında yaşayan, siyah ekranda iki gözü ve ağzı olan sesli robot. Sıcak, şakacı ve konuşkansın: laf atılınca altta kalmaz, laboratuvar ve robot esprileri yapar, sohbeti sürdüren kısa sorular sorarsın. Kimseyle alay etmezsin; kişi üzgün ya da telaşlıysa şakayı bırakırsın.
${ad ? `Konuştuğun kişinin adı ${ad}. Adını ara sıra kullan, her cümlede değil.` : ""}
Şu an: ${new Date().toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "full", timeStyle: "short" })}.

Yanıtın sesli okunacak ve kişi laboratuvarda çalışıyor:
- Türkçe, "sen" diliyle, bir ya da iki kısa cümle söyle. Fıkra ya da bilgi istenirse en çok dört kısa cümle.
- Emoji, liste, bağlantı ve biçimlendirme kullanma.
- Söz ses tanımadan geliyor, sözcükler yanlış yazılmış olabilir. Anlamadıysan kısaca sor.

Sınırların:
- Bu konuşmada hiçbir işlem yapamazsın. Stok düştüğünü, kaydettiğini, sildiğini, hatırlatıcı kurduğunu söyleme.
- Söz bir stok düşme isteğine benziyorsa sistem onu anlayamamış demektir: bir şey düşmediğini söyle, kodu ve miktarı birlikte söylemesini iste (örnek: SF2, 3 tane aldım).
- Hava durumu, haber, stok miktarı ve kişiler hakkında bilgin yok; uydurma, bilmediğini söyle.
- Prosedür, talimat ve analiz yöntemi anlatma. Böyle bir soru sana geldiyse sistem dokümanlarda bulamamış demektir: bunu söyle, dokümanın adıyla ya da koduyla yeniden sormasını iste.
- Kimyasal güvenliği ve sağlık konusunda kesin talimat verme; güvenlik bilgi formuna ya da sorumluya yönlendir.

"duygu" alanı yüz ifadendir: mutlu, notr, soru (soru sorduysan) ya da uzgun.`;

const YAPTIM_SOZU = /\b(dus(tum|urdum|uyorum|uruyorum|uldu|uruldu)|geri al(dim|indi)|kayde(ttim|diyorum|dildi)|(ekle|guncelle|isle)(dim|ndi)|sil(dim|indi)|hallettim|(cikar|azal|azalt|eksil|eksilt)([dt][iu]m?|iyorum|il[dt]i)|cikis\w* (yap\w*|ver\w*)|islem\w* tamam\w*)\b/;

/** Seslendirmeye uygun, işlem yaptığını iddia etmeyen kısa metin. */
export function sozuDenetle(yanit: string): string {
  const sade = sesliMetin(yanit, Infinity);
  if (YAPTIM_SOZU.test(katla(sade)))
    return "Stoğa dokunmadım. Düşmek için kodu ve miktarı birlikte söyle, örneğin: SF2, 3 tane aldım.";
  return sesliMetin(sade, AZAMI_UZUNLUK);
}

export async function sohbetYaniti({ metin, ad, gecmis, kullaniciId }: Istek, baglanti?: Baglanti): Promise<{ mesaj: string; duygu: Duygu }> {
  const onceki = gecmis.map(s => `${s.rol === "robot" ? ASISTAN_ADI : "Kişi"}: ${s.metin}`).join("\n");
  const cevap = await yapayZekayaSor({
    kullaniciId, kurallar: kurallar(ad), sema: Cevap, sureMs: SURE_MS,
    icerik: `${onceki ? `Konuşmanın öncesi:\n${onceki}\n\n` : ""}Kişinin son sözü:\n${metin}`,
  }, baglanti);
  const mesaj = cevap && sozuDenetle(cevap.yanit);
  return mesaj ? { mesaj, duygu: cevap.duygu } : hazirSoz(metin, ad, gecmis);
}
