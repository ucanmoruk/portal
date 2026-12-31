// Robotun ne söyleyeceğine ve stoğun düşüp düşmeyeceğine karar verir.
// Durum sunucuda tutulmaz: konuşmanın bağlamı istemciyle birlikte gidip gelir.
import { birakSozuMu, devamSozuMu, dokumanSozu, olurSozuMu, type DokumanIstegi, type DokumanYaniti, type Kaynak, type Okuma, type Secim } from "./dokuman";
import { adsizSoz, birimAdi, birimCevir, birimKodu, sehirle, sesliKomut, type Komut, type Miktar, type StokOzet } from "./komut";

export type Baglam = {
  /** Seçili, miktarı beklenen stok */
  stokId?: number;
  /** Stoğu söylenmeden önce duyulan miktar */
  miktar?: Miktar;
  /** Evet/hayır bekleyen düşüm; miktar stok birimindedir, metin kayda geçecek asıl cümledir */
  onay?: { stokId: number; miktar: number; metin: string };
  /** "Bunu mu demek istedin?" diye önerilen stok */
  oneri?: number;
  /** "Geri al" için son sesli düşüm ve onu kullanıcıya hatırlatan özet */
  son?: { hareketId: number; ozet: string };
  /** "Geri alayım mı?" sorusuna yanıt bekleniyor */
  geriAlOnay?: boolean;
  /** "Devam edeyim mi?" sorusuna yanıt bekleyen doküman okuması */
  okuma?: Okuma;
  /** "Hangi doküman?" sorusuna yanıt bekleniyor */
  secim?: Secim;
};
export type Duygu = "notr" | "mutlu" | "soru" | "uzgun";
export type Yanit = {
  mesaj: string;
  duygu: Duygu;
  baglam: Baglam;
  /** Yanıt stok işi değil sohbettir */
  sohbet?: true;
  /** Yanıtın okunduğu KYS dokümanı */
  kaynak?: Kaynak;
  islem?: { hareketId: number; kod: string; ad: string; miktar: number; birim: string; kalan: number; zaman: string };
};
export type Isler = {
  /** Yeterlilik kararı kilitli kayıtta verilir; yetersizse hiçbir şey yazılmaz. */
  dus: (istek: { stokId: number; miktar: number; metin: string }) => Promise<{ hareketId: number; kalan: number; zaman: string } | { yetersiz: true; mevcut: number }>;
  geriAl: (hareketId: number) => Promise<{ kod: string; ad: string; birim: string; miktar: number; kalan: number }>;
  /** Yalnızca konuşur; stok işlemlerine erişimi yoktur. */
  sohbet?: (metin: string) => Promise<{ mesaj: string; duygu: Duygu }>;
  /** KYS dokümanlarından okur; karşılığı yoksa null. */
  dokuman?: (istek: DokumanIstegi) => Promise<DokumanYaniti | null>;
};

const sayi = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 4 });
// Sayı ile birim satır sonunda ayrılmasın diye bölünmez boşluk.
const olcu = (n: number, birim: string) => `${sayi(n)}\u00a0${birimAdi(birim)}`;

/** Uzun ürün adlarını sesli okumaya uygun yerde keser. */
function kisaAd(s: StokOzet): string {
  const ad = s.ad.trim();
  if (ad.length <= 60) return `${s.kod}, ${ad}`;
  return `${s.kod}, ${ad.slice(0, 60).replace(/\s+\S*$/, "")}`;
}

export async function asistanYanitla(
  girdi: { ifadeler: string[]; barkod?: string; baglam: Baglam; sohbetSuruyor?: boolean },
  stoklar: StokOzet[],
  isler: Isler,
): Promise<Yanit> {
  // Doküman okuması yalnızca hemen sonraki söze kadar geçerlidir: fıkraya "evet" demek okumayı sürdürmesin.
  const { okuma, secim, ...baglam } = girdi.baglam;
  const son: Baglam = baglam.son ? { son: baglam.son } : {};
  const bul = (id?: number) => stoklar.find(s => s.id === id);

  const miktarSor = (s: StokOzet, giris = `${kisaAd(s)}. Stokta ${olcu(s.stokMiktari, s.birim)} var.`): Yanit =>
    ({ mesaj: `${giris} Kaç ${birimAdi(s.birim)}?`, duygu: "soru", baglam: { ...son, stokId: s.id } });

  const metin = girdi.ifadeler[0] ?? "";
  const yetersiz = (s: StokOzet, miktar: number, mevcut: number): Yanit => ({
    mesaj: `${kisaAd(s)}. Stokta ${olcu(mevcut, s.birim)} görünüyor, ${olcu(miktar, s.birim)} düşemedim.`,
    duygu: "uzgun", baglam: { ...son, stokId: s.id },
  });

  const dus = async (s: StokOzet, miktar: number, soylenen = metin): Promise<Yanit> => {
    const kayit = await isler.dus({ stokId: s.id, miktar, metin: soylenen });
    if ("yetersiz" in kayit) return yetersiz(s, miktar, kayit.mevcut);
    const kritik = s.kritikLimit > 0 && kayit.kalan <= s.kritikLimit ? " Stok kritik seviyede." : "";
    return {
      mesaj: `${kisaAd(s)}. ${olcu(miktar, s.birim)} düştüm. Kalan ${olcu(kayit.kalan, s.birim)}.${kritik}`,
      duygu: "mutlu",
      baglam: { son: { hareketId: kayit.hareketId, ozet: `${s.kod}, ${olcu(miktar, s.birim)}` } },
      islem: { hareketId: kayit.hareketId, kod: s.kod, ad: s.ad, miktar, birim: birimAdi(s.birim), kalan: kayit.kalan, zaman: kayit.zaman },
    };
  };

  /** Miktarı stok birimine çevirir; bağdaşmıyorsa tahmin yürütmeden doğru birimi sorar. */
  const isle = async (s: StokOzet, m: Miktar, kesin: boolean, { tanimsizBirim = false, belirsizSayi = false, giris = "" } = {}): Promise<Yanit> => {
    const miktar = tanimsizBirim ? null : birimCevir(m.deger, m.birim, s.birim);
    if (miktar === null) return miktarSor(s, `${kisaAd(s)}. Bu stok ${birimAdi(s.birim)} ile takip ediliyor.`);
    if (miktar <= 0) return miktarSor(s, "Miktar sıfırdan büyük olmalı.");
    if (kesin) return dus(s, miktar);
    if (miktar > s.stokMiktari) return yetersiz(s, miktar, s.stokMiktari);
    // "1.250" ondalık da olabilir: binlik ayraçsız yazılır, doğrusu nasıl söylenir belirtilir.
    const soru = belirsizSayi
      ? `${miktar}\u00a0${birimAdi(s.birim)} düşeyim mi? Ondalıklıysa hayır de ve "virgül" diyerek söyle.`
      : `${olcu(miktar, s.birim)} düşeyim mi?`;
    return { mesaj: `${giris}${kisaAd(s)}. ${soru}`, duygu: "soru", baglam: { ...son, onay: { stokId: s.id, miktar, metin } } };
  };

  const stokSecildi = (s: StokOzet) => (baglam.miktar ? isle(s, baglam.miktar, false) : Promise.resolve(miktarSor(s)));

  if (girdi.barkod) {
    const s = stoklar.find(x => x.barkod === girdi.barkod);
    return s ? stokSecildi(s) : { mesaj: "Bu barkodla kayıtlı bir stok bulamadım.", duygu: "uzgun", baglam: son };
  }

  const secili = bul(baglam.stokId ?? baglam.onay?.stokId);
  const geriAlSor = (): Yanit => ({ mesaj: `Son düşüm: ${baglam.son!.ozet}. Geri alayım mı?`, duygu: "soru", baglam: { ...son, geriAlOnay: true } });
  const geriAl = async (): Promise<Yanit> => {
    const g = await isler.geriAl(baglam.son!.hareketId);
    return { mesaj: `Geri aldım. ${g.kod}, ${olcu(g.miktar, g.birim)} stoğa döndü. Şimdi ${olcu(g.kalan, g.birim)} var.`, duygu: "mutlu", baglam: {} };
  };
  /** İtiraz: bekleyen iş varsa bırakılır; yoksa az önceki düşüm kastediliyordur. */
  const itiraz = (mesaj: string): Yanit => {
    if (baglam.geriAlOnay) return { mesaj: "Tamam, kayıt olduğu gibi duruyor.", duygu: "notr", baglam: son };
    if (!secili && !baglam.miktar && !baglam.oneri && baglam.son) return geriAlSor();
    return { mesaj, duygu: "notr", baglam: son };
  };

  const komut: Komut = sesliKomut(girdi.ifadeler, stoklar, Boolean(secili));

  const isBekliyor = Boolean(secili || baglam.miktar || baglam.oneri || baglam.geriAlOnay);
  const soz = adsizSoz(metin), sozTuru = dokumanSozu(soz) ?? (komut.tip === "kodYok" ? "kod" : null); // "EK203-01" gibi kodlar stokta yoksa doküman olabilir
  if (isler.dokuman && !isBekliyor && soz) {
    const oku = async (istek: Omit<DokumanIstegi, "metin">): Promise<Yanit | null> => {
      const y = await isler.dokuman!({ metin: soz, ...istek });
      return y && { mesaj: y.mesaj, duygu: y.duygu, baglam: { ...son, ...(y.okuma && { okuma: y.okuma }), ...(y.secim && { secim: y.secim }) }, ...(y.kaynak && { kaynak: y.kaynak }) };
    };
    if (okuma && (komut.tip === "evet" || devamSozuMu(soz) || olurSozuMu(soz))) return (await oku({ tur: "acik", okuma }))!;
    if (!okuma && !girdi.sohbetSuruyor && devamSozuMu(soz)) return { mesaj: "Okuyacağım başka bir şey kalmadı. Yeni bir soru sorabilirsin.", duygu: "notr", baglam };
    if ((okuma || secim) && (["hayir", "iptal"].includes(komut.tip) || (komut.tip === "olumsuz" && !sozTuru) || birakSozuMu(soz))) return { mesaj: "Tamam, burada bıraktım.", duygu: "notr", baglam };
    const stokIsi = "stok" in komut && Boolean(komut.stok);
    // "F150 3 tane aldım": doküman kodunu andırsa da miktar söylendiyse stok işidir.
    const miktarli = komut.tip === "miktar" || (komut.tip === "yakinKod" && Boolean(komut.miktar));
    const baskaIs = ["evet", "hayir", "iptal", "geriAl"].includes(komut.tip) || (stokIsi && !(sozTuru === "acik" && komut.tip === "stok")) || (sozTuru === "kod" && miktarli && !secim);
    if ((sozTuru || secim) && !baskaIs) {
      const y = await oku({ tur: sozTuru, secim, onceki: okuma });
      if (y && (y.kaynak || y.baglam.secim || !stokIsi)) return y;
    }
  }
  // Fıkradan sonra "bir tane daha" stok miktarı değildir.
  const birDaha = ((komut.tip === "miktar" && !komut.stok) || komut.tip === "yalinSayi") && /\bdaha\b/i.test(metin);
  // "Numune alma nasıl yapılır" olumsuz fiile benzer ama az önceki düşüme itiraz değildir.
  const sohbetSozu = komut.tip === "bos" || (komut.tip === "olumsuz" && Boolean(sozTuru)) || (girdi.sohbetSuruyor && (birDaha || ["evet", "hayir", "iptal", "olumsuz"].includes(komut.tip)));
  if (isler.sohbet && metin.trim() && !isBekliyor && sohbetSozu) return { ...(await isler.sohbet(metin)), baglam, sohbet: true };

  switch (komut.tip) {
    case "stok":
      return stokSecildi(komut.stok);
    case "miktar": {
      // "Hayır, SF12 5 tane": az önceki düşüm yanlıştı; önce o geri alınmazsa stok iki kez düşer.
      if (komut.itiraz && !isBekliyor && baglam.son) return geriAlSor();
      if (komut.stok) {
        // "B10 5 aldım": birim söylenmediyse yalnızca adetli stokta tahmin güvenlidir.
        const birimBelli = Boolean(komut.miktar.birim) || birimKodu(komut.stok.birim) === "adet";
        return isle(komut.stok, komut.miktar, komut.kesin && birimBelli, komut);
      }
      if (secili) return isle(secili, komut.miktar, komut.kesin, komut);
      const onerilen = bul(baglam.oneri);
      if (onerilen) return isle(onerilen, komut.miktar, false, komut);
      return { mesaj: "Hangi stok? Kodunu söyle ya da barkodunu okut.", duygu: "soru", baglam: { ...son, miktar: komut.tanimsizBirim ? undefined : komut.miktar } };
    }
    case "evet": {
      if (baglam.geriAlOnay && baglam.son) return geriAl();
      const s = bul(baglam.onay?.stokId);
      if (s && baglam.onay) return dus(s, baglam.onay.miktar, baglam.onay.metin);
      const onerilen = bul(baglam.oneri);
      if (onerilen) return stokSecildi(onerilen);
      return { mesaj: "Onay bekleyen bir işlem yok. Stok kodunu ve miktarı söyle.", duygu: "notr", baglam };
    }
    case "hayir":
      if (baglam.oneri) return { mesaj: "Tamam. Harfleri şehirle söyle, örneğin Sinop Fatsa 15.", duygu: "soru", baglam: { ...son, ...(baglam.miktar && { miktar: baglam.miktar }) } };
      return itiraz("Tamam, düşmedim. Kodu ve miktarı yeniden söyle.");
    case "iptal":
      return itiraz("Tamam, vazgeçtim.");
    case "geriAl":
      if (!baglam.son) return { mesaj: "Geri alacağım bir işlem yok.", duygu: "notr", baglam };
      return komut.belirli ? geriAlSor() : geriAl();
    case "olumsuz":
      return itiraz("Tamam, stoktan bir şey düşmedim.");
    case "giris":
      return { mesaj: "Şimdilik yalnızca stok düşebiliyorum. Girişi Stok Ekle / Düş ekranından yapabilirsin.", duygu: "uzgun", baglam: son };
    case "coklu":
      return { mesaj: "Tek seferde bir stok ve bir miktar söyle.", duygu: "soru", baglam };
    case "ayrilamadi":
      if (secili) return miktarSor(secili, `Anlayamadım. ${kisaAd(secili)}.`);
      return { mesaj: "Kodla miktarı ayıramadım. Önce yalnızca kodu söyle.", duygu: "soru", baglam: son };
    case "kodYok":
      return { mesaj: `${komut.soylenen} kodlu bir stok bulamadım.`, duygu: "uzgun", baglam };
    case "yalinSayi":
      return { mesaj: `Yalnızca ${komut.soylenen} duydum, kodun harfini duyamadım. Şehirle söyle, örneğin Sinop Fatsa 15.`, duygu: "soru", baglam: son };
    case "yakinKod": {
      const giris = `${komut.soylenen} diye bir kod yok. `, miktar = komut.miktar ?? baglam.miktar;
      const [ilk, ...digerleri] = komut.adaylar;
      if (!digerleri.length) {
        if (miktar) return isle(ilk, miktar, false, { giris });
        return { mesaj: `${giris}${kisaAd(ilk)}: bunu mu demek istedin?`, duygu: "soru", baglam: { ...son, oneri: ilk.id } };
      }
      const secenekler = komut.adaylar.slice(0, 3).map(s => `${s.kod} için ${sehirle(s.kod)}`);
      return { mesaj: `${giris}Harfi şehirle söyle: ${secenekler.join(", ")}.`, duygu: "soru", baglam: { ...son, ...(miktar && { miktar }) } };
    }
    default:
      if (secili && !baglam.onay) return miktarSor(secili);
      return { mesaj: baglam.onay ? "Evet ya da hayır de." : "Anlayamadım. Örneğin: SF2, 3 tane aldım.", duygu: "soru", baglam };
  }
}
