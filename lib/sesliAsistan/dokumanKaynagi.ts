// KYS dokümanlarını asistan için okur. Metinler bellekte tutulur; yalnızca değişen doküman yeniden okunur.
import { cosmoPool } from "@/lib/db";
import { ensureKysDokumanSchema } from "@/lib/kysDokumanStore";
import { dokumanYetkileri } from "@/lib/kysDokumanYetki";
import type { PortalUser } from "@/lib/portalYetki";
import { bolumlere, dizinle, dokumanYaniti, oncekiYerler, type Bolum, type Dizin, type DokumanIstegi, type DokumanYaniti } from "./dokuman";
import { dokumanCevabi, enYakinBolum } from "./dokumanCevap";
import { katla } from "./komut";
import type { Baglanti } from "./yapayZeka";

type Satir = { ID: number; Kod: string; Baslik: string; Durum: string; UpdatedAt: Date | string; DosyaVar: number | null };

const TAZELIK_MS = 60_000;
let okunanlar = new Map<number, { surum: string; bolumler: Bolum[] }>();
let son: { zaman: number; dizin: Promise<Dizin> } | undefined;
let kurulu: { imza: string; dizin: Dizin } | undefined;
/** İçerikte gömülü resimler var; tek sorguda hepsini istemek büyük paket olur. */
const PARTI = 40;

const surum = (s: Satir) => `${s.UpdatedAt instanceof Date ? s.UpdatedAt.toISOString() : s.UpdatedAt}|${s.DosyaVar ? "dosya" : ""}`;

async function yukle(): Promise<Dizin> {
  await ensureKysDokumanSchema();
  const pool = await cosmoPool;
  const liste = (await pool.request().input("Arsiv", "Arşiv").input("Silindi", "Silindi")
    .query("SELECT ID, Kod, Baslik, Durum, UpdatedAt, (SELECT MIN(1) FROM KysDokumanDosya WHERE KysDokumanDosya.DokumanID = KysDokuman.ID) AS DosyaVar FROM KysDokuman WHERE Durum <> @Arsiv AND Durum <> @Silindi")).recordset as Satir[];
  const imza = JSON.stringify(liste.map(s => [s.ID, s.Kod, s.Baslik, s.Durum, surum(s)]));
  if (kurulu?.imza === imza) return kurulu.dizin;
  // Dosya yüklenen dokümanda ekran dosyayı gösterir; içerikte kalan eski metin okunmaz.
  const degisen = liste.filter(s => !s.DosyaVar && okunanlar.get(Number(s.ID))?.surum !== surum(s)).map(s => Number(s.ID));
  const yeni = new Map<number, Bolum[]>();
  for (let i = 0; i < degisen.length; i += PARTI) {
    const parti = (await pool.request().query(`SELECT ID, Icerik FROM KysDokuman WHERE ID IN (${degisen.slice(i, i + PARTI).join(",")})`)).recordset as { ID: number; Icerik: string | null }[];
    for (const { ID, Icerik } of parti) yeni.set(Number(ID), bolumlere(Icerik ?? ""));
  }
  okunanlar = new Map(liste.map(s => {
    const id = Number(s.ID);
    return [id, { surum: surum(s), bolumler: s.DosyaVar ? [] : yeni.get(id) ?? okunanlar.get(id)?.bolumler ?? [] }];
  }));
  const dizin = dizinle(liste.map(s => ({
    id: Number(s.ID), kod: String(s.Kod), baslik: String(s.Baslik), yayinda: s.Durum === "Yayında", bolumler: okunanlar.get(Number(s.ID))!.bolumler,
  })));
  kurulu = { imza, dizin };
  return dizin;
}

function dizinAl(): Promise<Dizin> {
  if (son && Date.now() - son.zaman < TAZELIK_MS) return son.dizin;
  const bu = { zaman: Date.now(), dizin: yukle() };
  son = bu;
  bu.dizin.catch(() => { if (son === bu) son = undefined; });
  return bu.dizin;
}

/** "Aynen oku", "P113'ü okur musun": metnin kendisi isteniyor, cümle kurulmaz. */
const AYNEN = /\b(aynen|kelimesi kelimesine|oldugu gibi|oku(r|yabilir)?)\b/;

async function yanitla(istek: DokumanIstegi, user: PortalUser, baglanti?: Baglanti): Promise<DokumanYaniti | null> {
  const dizin = await dizinAl(), yanit = dokumanYaniti(dizin, istek);
  if (yanit && !yanit.bulgu) return yanit;
  const { bulgu, ...okunan } = yanit ?? {};
  // Sözün dokümanda karşılığı yoksa bile az önceki yanıtın devamı olabilir: "peki kaç dakika beklenir".
  const aranacak = bulgu ?? (istek.onceki && istek.tur === "olasi" ? { soru: istek.metin, yerler: oncekiYerler(dizin, istek.metin, istek.onceki) } : null);
  const aynen = yanit ? okunan as DokumanYaniti : null;
  if (!aranacak || AYNEN.test(katla(istek.metin))) return aynen;
  const cevap = await dokumanCevabi(aranacak, String(user.userId), baglanti);
  if (cevap === "yok") return aynen && enYakinBolum(aranacak);
  // Denetimden geçmeyen yanıtın sorusu sohbete bırakılmaz: orada değerleri denetleyen yok.
  if (cevap === "guvensiz") return aynen ?? enYakinBolum(aranacak);
  return cevap ?? aynen;
}

/** Doküman ekranıyla aynı görüntüleme yetkisini ister. Okunamazsa stok komutları etkilenmez. */
export async function dokumanSor(istek: DokumanIstegi, user: PortalUser, baglanti?: Baglanti): Promise<DokumanYaniti | null> {
  if (!dokumanYetkileri(user).goruntule) return istek.tur === "acik" ? { mesaj: "KYS dokümanlarını görme yetkin yok.", duygu: "uzgun" } : null;
  try {
    return await yanitla(istek, user, baglanti);
  } catch (hata) {
    console.error("Sesli asistan dokümanları okuyamadı:", hata);
    return istek.tur === "acik" ? { mesaj: "Dokümanlara şu an ulaşamıyorum, birazdan yeniden dene.", duygu: "uzgun" } : null;
  }
}
