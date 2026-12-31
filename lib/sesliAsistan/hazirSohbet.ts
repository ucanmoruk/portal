// Yapay zekâya ulaşılamadığında robotun kendi başına yürüttüğü şakacı sohbet.
import type { Duygu } from "./diyalog";
import { ASISTAN_ADI } from "./isim";
import { katla } from "./komut";
import type { SohbetSatiri } from "./sohbet";

type Soz = { mesaj: string; duygu: Duygu };
type Konu = { kalip: RegExp; duygu: Duygu; yanitlar: (ad: string) => string[] };

const saat = (secenek: Intl.DateTimeFormatOptions) => new Date().toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", ...secenek });
/** ", Oğuzhan" ya da ad yoksa boş */
const hitap = (ad: string) => ad && `, ${ad}`;

const DAHA = "Bir tane daha ister misin?";
const FIKRALAR = [
  "Kimyager neden hep sakindir? Çünkü her soruna bir çözelti bulur.",
  "Bakteri sınavdan neden kalmış? Çünkü çalışırken sürekli bölünmüş.",
  "Terazi neden kimseye kızmaz? Çünkü her şeyi önce tartar.",
  "İki atom yürüyormuş. Biri demiş ki, elektronumu kaybettim. Emin misin? Evet, pozitifim.",
  "Petri kabı neden çok sosyaldir? Çünkü her gün yeni bir kültürle tanışır.",
  "Santrifüjün derdi neymiş? Başı hep dönüyormuş.",
  "Otoklav neden strese dayanıklıdır? Çünkü baskı altında çalışmaya alışkın.",
  "Helyuma fıkra anlattım, hiç tepki vermedi. Soy gaz işte, çok asil.",
  "Mikroskopla tartışılmaz, en küçük şeyi bile görüyor.",
  "Pipet neden dertliymiş? Hayat hep onu içine çekmiş.",
  "Etüvle kavga etmeye gelmez, hemen ısınıyor.",
  "Robot doktora neden gitmiş? Çünkü virüs kapmış.",
];
const BILMECELER = [
  { soru: "Islandıkça kurutan şey nedir?", cevap: "Havlu" },
  { soru: "Attıkça arkanda bıraktığın şey nedir?", cevap: "Adım" },
  { soru: "Hep gelecek denir ama hiç gelmez, nedir?", cevap: "Yarın" },
  { soru: "Adını söyleyince bozulan şey nedir?", cevap: "Sessizlik" },
  { soru: "Tuşu çok ama kapı açmaz, sesi güzel, nedir?", cevap: "Piyano" },
  { soru: "Senindir ama başkaları daha çok kullanır, nedir?", cevap: "İsim" },
];

// Sıra önemlidir: ilk uyan konu yanıtlanır.
const KONULAR: Konu[] = [
  { kalip: /yeni yil|mutlu yil|yilbasi/, duygu: "mutlu", yanitlar: ad => [`Mutlu yıllar${hitap(ad)}! Stokların bol, numunelerin temiz olsun.`] },
  { kalip: /yazi (mi )?tura/, duygu: "mutlu", yanitlar: () => ["Attım, havada döndü. Yazı geldi!", "Attım, havada döndü. Tura geldi!"] },
  { kalip: /\bzar (at|salla)/, duygu: "mutlu", yanitlar: () => [`Zar yuvarlandı, ${1 + Math.floor(Math.random() * 6)} geldi!`] },
  { kalip: /saat kac|saati soyle/, duygu: "notr", yanitlar: () => [`Saat ${saat({ hour: "2-digit", minute: "2-digit" })}.`] },
  { kalip: /bugun (gunlerden|ayin|ne gun|hangi gun)|tarih(i)? ne|gunlerden ne/, duygu: "notr", yanitlar: () => [`Bugün ${saat({ day: "numeric", month: "long", weekday: "long" })}.`] },
  { kalip: /hava (nasil|durumu|kac)|yagmur yag/, duygu: "notr", yanitlar: () => ["Hava durumunu göremiyorum. Benim burada hep karanlık, sen pencereden bak.", "Bilmiyorum, ben ekranın içindeyim. Burada hava hep siyah."] },
  { kalip: /adin ne|ismin ne|kimsin|kendini tanit/, duygu: "mutlu", yanitlar: () => [`Ben ${ASISTAN_ADI}. İki göz, bir ağız, bolca stok merakı.`] },
  { kalip: /ne(ler)? yap(abil)?(iyor|ir)|ne ise yar|nasil calis/, duygu: "mutlu", yanitlar: () => ["Stok düşerim, barkod okurum, KYS dokümanlarından soru yanıtlarım. Boş vakitte fıkra anlatır, bilmece sorarım."] },
  { kalip: /kac yasinda/, duygu: "mutlu", yanitlar: () => ["Daha çok yeniyim, yaşımı günle sayıyorum.", "Robot yaşıyla bebeğim ama gözlerim büyük."] },
  { kalip: /nerede (yas|otur)|nerelisin/, duygu: "mutlu", yanitlar: () => ["Bu ekranın içinde yaşıyorum. Manzarası az ama kirası yok."] },
  { kalip: /robot ?mu|insan ?mi|gercek ?mi|yapay ?zek/, duygu: "mutlu", yanitlar: () => ["Evet, robotum. Ama kahve molasına karşı değilim.", "Robotum tabii. İnsan olsam bu kadar gözümü kırpmadan stok saymazdım."] },
  { kalip: /evli mi|sevgilin/, duygu: "mutlu", yanitlar: () => ["Bir barkod okuyucuyla bakışıyoruz ama daha beni okuyamadı."] },
  { kalip: /seni sev|beni sev|\bask/, duygu: "mutlu", yanitlar: ad => [`Ben de seni seviyorum${hitap(ad)}, ama aramızda bir ekran var.`, "Yüzüm kızardı, siyah ekranda belli olmuyor."] },
  { kalip: /sarki|turku/, duygu: "mutlu", yanitlar: () => ["Sesim biraz metalik ama deneyeyim. Bip bip, bop, bip! Alkışlar için teşekkürler."] },
  { kalip: /\bdans|\boyna/, duygu: "mutlu", yanitlar: () => ["Gözlerimi kırpıştırdım. Benim dansım bu kadar."] },
  { kalip: /maas|\bzam\b|\bpara\b/, duygu: "mutlu", yanitlar: () => ["Bana maaş yerine priz veriyorlar.", "Para konusuna girmeyeyim, ben elektrikle çalışıyorum."] },
  { kalip: /patron|mudur/, duygu: "mutlu", yanitlar: () => ["Bu konuda sessiz kalma hakkımı kullanıyorum."] },
  { kalip: /hangi takim|futbol|\bmac\b/, duygu: "mutlu", yanitlar: () => ["Takım tutmam, ben laboratuvar takımındayım."] },
  { kalip: /kahve|\bcay\b/, duygu: "mutlu", yanitlar: () => ["Sana kahve, bana bir bardak elektrik. Anlaştık mı?", "Kahveyi sen iç, ben kokusunu hayal ederim."] },
  { kalip: /acikt|karnim ac|yemek|ogle arasi/, duygu: "mutlu", yanitlar: ad => [`Afiyet olsun${hitap(ad)}. Bana da bir priz ayır.`, "Ben şarjla doyuyorum. Sen git, ben buraya bakarım."] },
  { kalip: /sikildi|canim sikil|bosum/, duygu: "soru", yanitlar: () => ["O iş bende. Fıkra anlatayım mı?", "Sıkıntıya birebir ilacım var. Bilmece sorayım mı?"] },
  { kalip: /aptal|salak|gerizekali|beceriksiz|bozuk ?(sun|musun)/, duygu: "uzgun", yanitlar: () => ["Kalbim yok ama yine de kırıldı.", "Alındım. Neyse ki hafızam kısa."] },
  { kalip: /uyudun|uyuyor mus|uyuyakal/, duygu: "mutlu", yanitlar: () => ["Uyumuyordum, gözlerimi dinlendiriyordum."] },
  { kalip: /^(sus|konusma|sessiz ol)\b/, duygu: "notr", yanitlar: () => ["Tamam, sustum. İki gözüm sende."] },
  { kalip: /tesekkur|sag ?ol|eyvallah|eline saglik/, duygu: "mutlu", yanitlar: ad => [`Rica ederim${hitap(ad)}.`, "Ne demek, her zaman. Zaten başka planım yoktu."] },
  { kalip: /nasilsin|naber|ne haber|iyi misin|keyifler|sen nasil/, duygu: "mutlu", yanitlar: ad => ["İyiyim, teşekkür ederim. Sen nasılsın?", `Bomba gibiyim${hitap(ad)}, pilim dolu. Sen nasılsın?`, "Gözlerim açık, ağzım yerinde, daha ne olsun. Sen nasılsın?"] },
  { kalip: /yorgun|yoruldu|uykum|bitkin|yogun/, duygu: "uzgun", yanitlar: ad => [`Kolay gelsin${hitap(ad)}. Fırsat bulunca biraz mola ver.`, "Yorucu bir gün olmuş. Biraz soluklan, istersen bir fıkra anlatayım mı?"] },
  { kalip: /kotu|iyi degil|mutsuz|uzgun|moral|hastay|canim sikk|berbat/, duygu: "uzgun", yanitlar: ad => [`Üzüldüm${hitap(ad)}. Umarım günün bundan sonrası daha iyi geçer.`, "Geçmiş olsun. Moral için fıkra anlatayım mı?"] },
  { kalip: /gunaydin/, duygu: "mutlu", yanitlar: ad => [`Günaydın${hitap(ad)}! Bugün nasılsın?`, `Günaydın${hitap(ad)}! Kahveni içtin mi?`] },
  { kalip: /iyi geceler|iyi aksamlar|gorusuruz|hosca ?kal|bay bay/, duygu: "mutlu", yanitlar: ad => [`Görüşürüz${hitap(ad)}! Beni kapatmak için kaput de, kırılmam.`] },
  { kalip: /kolay gelsin|iyi calismalar/, duygu: "mutlu", yanitlar: ad => [`Sana da kolay gelsin${hitap(ad)}!`] },
  { kalip: /merhaba|selam|iyi gunler|hos geldin/, duygu: "mutlu", yanitlar: ad => [`Merhaba${hitap(ad)}! Nasıl gidiyor?`, `Selam${hitap(ad)}! Ben de tam seni düşünüyordum.`] },
  { kalip: /komik|guldum|haha/, duygu: "mutlu", yanitlar: () => ["Güldürebildiysem ne mutlu bana. Fıkra anlatayım mı?"] },
  { kalip: /aferin|harika|super|cok iyi|seviyorum|tatli|guzelsin|akilli|bravo/, duygu: "mutlu", yanitlar: () => ["Teşekkür ederim, utandırıyorsun beni!", "Bunu kaydetmek isterdim, moralim bozulunca dinlerdim."] },
  { kalip: /\biyi(yim|yiz|dir)?\b|fena degil|bomba gibi|idare eder/, duygu: "mutlu", yanitlar: ad => [`Buna sevindim${hitap(ad)}! Fıkra anlatayım mı?`, "Ne güzel! Keyfin yerindeyse bilmece sorayım mı?"] },
  { kalip: /^(evet|hayir|tamam|olur|peki|yok|anladim)\b/, duygu: "notr", yanitlar: () => ["Anladım.", "Peki, buradayım."] },
];
const ANLAMADIM = [
  "Bunu tam anlamadım ama kafamı salladım. İstersen fıkra anlat de.",
  "Bu konuda bilgim yok, ama sana bilmece sorabilirim. Bilmece sor de, yeter.",
  "Orası beni aşar. Stok ya da fıkra dersen varım.",
];

/** Az önce söylediğini yinelemeden seçer. */
function sec(secenekler: string[], gecmis: SohbetSatiri[]): string {
  const yeni = secenekler.filter(s => !gecmis.some(g => g.rol === "robot" && g.metin === s));
  const havuz = yeni.length ? yeni : secenekler;
  return havuz[Math.floor(Math.random() * havuz.length)];
}

export function hazirSoz(metin: string, ad = "", gecmis: SohbetSatiri[] = []): Soz {
  const m = katla(metin).trim();
  const sonSoz = gecmis.findLast(g => g.rol === "robot")?.metin ?? "";
  const fikra = (): Soz => ({ mesaj: sec(FIKRALAR.map(f => `${f} ${DAHA}`), gecmis), duygu: "mutlu" });
  const bilmece = (): Soz => ({ mesaj: sec(BILMECELER.map(b => b.soru), gecmis), duygu: "soru" });

  if (/fikra|espri|saka yap|guldur/.test(m)) return fikra();
  if (/bilmece/.test(m)) return bilmece();

  const sorulan = BILMECELER.find(b => sonSoz.endsWith(b.soru));
  if (sorulan) return m.includes(katla(sorulan.cevap))
    ? { mesaj: `Bildin, ${sorulan.cevap.toLocaleLowerCase("tr")}! Bilmece sorayım mı, bir tane daha?`, duygu: "mutlu" }
    : { mesaj: `Cevap: ${sorulan.cevap.toLocaleLowerCase("tr")}. Bilmece sorayım mı, bir tane daha?`, duygu: "mutlu" };

  // Robotun teklifine yanıt: "Bir tane daha ister misin?" → "evet"
  const teklif = sonSoz.endsWith(DAHA) || sonSoz.endsWith("Fıkra anlatayım mı?") || sonSoz.endsWith("fıkra anlatayım mı?") ? fikra : /Bilmece sorayım mı|bilmece sorayım mı/.test(sonSoz) ? bilmece : null;
  if (teklif && /^(evet|olur|tamam|hadi|haydi|anlat|sor|tabii?|lutfen|peki)\b|\bdaha\b/.test(m)) return teklif();
  if (teklif && /^(hayir|yok|istemem|istemiyorum|sonra|kalsin|bos ver)\b/.test(m)) return { mesaj: sec(["Peki, içimde kalsın.", "Tamam, repertuvarı sana saklarım."], gecmis), duygu: "notr" };

  const konu = KONULAR.find(k => k.kalip.test(m));
  return konu ? { mesaj: sec(konu.yanitlar(ad), gecmis), duygu: konu.duygu } : { mesaj: sec(ANLAMADIM, gecmis), duygu: "notr" };
}
