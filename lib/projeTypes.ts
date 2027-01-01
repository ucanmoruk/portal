// Projeler modülünün istemci ve sunucuda ortak kullanılan tipleri.

export const PROJE_MENU_KEY = "iletisim.projeler";
export const PROJE_DURUMLARI = ["Yeni", "Devam Ediyor", "Tamamlandı"] as const;
export type ProjeDurum = (typeof PROJE_DURUMLARI)[number];

/** Tarih her zaman YYYY-MM-DD biçimindedir. */
export type Proje = { id: number; ad: string; kategori: string; tarih: string; durum: ProjeDurum; olusturanAd: string; bolumSayisi: number };
export type ProjeBolum = { id: number; baslik: string; icerik: string; guncelleyenAd: string; /** ISO 8601, UTC */ guncellemeTarihi: string };
export type ProjeDetay = Proje & { bolumler: ProjeBolum[] };
export type ProjeStats = { toplam: number } & Record<ProjeDurum, number>;

export const PROJE_ISLEMLERI = {
  "proje-olusturuldu": "projeyi oluşturdu",
  "proje-guncellendi": "proje bilgilerini değiştirdi",
  "bolum-onceki": "bölümünü geçmiş tutulmaya başlamadan önce düzenledi",
  "bolum-eklendi": "bölümünü ekledi",
  "bolum-guncellendi": "bölümünü düzenledi",
  "bolum-silindi": "bölümünü sildi",
  "bolum-geri-yuklendi": "bölümünün eski bir sürümünü geri yükledi",
  "bolum-siralandi": "bölümlerin sırasını değiştirdi",
} as const;
export type ProjeIslem = keyof typeof PROJE_ISLEMLERI;
export type ProjeDegisiklik = { alan: string; onceki: string; yeni: string };
export type ProjeKatki = { ad: string; adet: number };
export type ProjeGecmisKaydi = {
  id: number;
  islem: ProjeIslem;
  bolumId: number | null;
  bolumBaslik: string;
  degisiklikler: ProjeDegisiklik[];
  /** Bölümün o andaki metni saklandıysa true */
  surumVar: boolean;
  kullaniciAd: string;
  /** ISO 8601, UTC */
  tarih: string;
};
export type ProjeGecmis = { data: ProjeGecmisKaydi[]; total: number; page: number; totalPages: number; katkilar: ProjeKatki[] };
export type ProjeSurum = { baslik: string; icerik: string };
export type ProjeSurumDetay = { kayit: ProjeGecmisKaydi; surum: ProjeSurum; onceki: ProjeSurum | null };

/** UTC ISO zamanı → yerel "02.01.2027 01:17" */
export const formatZaman = (value: string) => new Date(value).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export const PROJE_GORSEL_LIMIT = 5 * 1024 * 1024;

export function formatTarih(value: string): string {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : value || "-";
}

/** Yerel saate göre bugünün tarihi (YYYY-MM-DD). */
export function bugun(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
