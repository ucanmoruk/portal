// Robotun dinle → çöz → konuş döngüsü. React'ten bağımsızdır; bileşen yalnızca görünümü okur.
import type { Baglam, Duygu, Yanit } from "./diyalog";
import type { Kaynak } from "./dokuman";
import { ASISTAN_ADI } from "./isim";
import { adGeciyorMu, adsizSoz, barkodKomutuMu, kapatmaKomutuMu } from "./komut";
import type { SohbetSatiri } from "./sohbet";

export type Durum = "dinliyor" | "duyuyor" | "dusunuyor" | "konusuyor" | "barkod" | "uyuyor" | "durdu" | "kapaniyor";
export type Gorunum = {
  durum: Durum;
  duygu: Duygu;
  mesaj: string;
  duyulan: string;
  islem?: Yanit["islem"];
  /** Okunan doküman; ekranda bağlantısı gösterilir */
  kaynak?: Kaynak;
  /** Mikrofon kullanılamıyorsa komut yazılarak verilir */
  yaziGerekli: boolean;
  /** Uyurken mikrofon açık ve yalnızca adını bekliyor */
  adiBekliyor: boolean;
};

// TypeScript'in DOM kütüphanesinde ses tanıma tipleri yok; kullanılan kadarı.
type TanimaSonucu = { isFinal: boolean; length: number; [i: number]: { transcript: string } };
type Tanima = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  onresult: ((e: { results: { length: number; [i: number]: TanimaSonucu } }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
type TanimaSinifi = new () => Tanima;

const ILK_MESAJ = "Seni dinliyorum. Örneğin: SF2, 3 tane aldım.";
const UYKU_MS = 90_000;
/** Yalnızca sohbet edilirken uyanık kalma süresi: ortamdaki konuşma robotu süresiz dinletmesin. */
const SOHBET_MS = 5 * 60_000;
/** Uykuda adını bekleme süresi; sonra mikrofon tümüyle kapanır (pil ve mahremiyet). */
const AD_BEKLEME_MS = 15 * 60_000;
/** Tarayıcı mikrofonu hiç açmadan art arda bu kadar kez kapanırsa "dinliyorum" denmez. */
const ACILMAMA_SINIRI = 3;
const GECMIS_SINIRI = 8;
/** Adıyla seslenilince sırayla söylenir */
const UYANMA_SOZLERI = [
  (ad: string) => `Efendim${ad && ` ${ad}`}?`,
  () => "Uyumuyordum, gözlerimi dinlendiriyordum. Buyur?",
  (ad: string) => `Buradayım${ad && ` ${ad}`}. Fıkra mı, stok mu?`,
  () => "Adımı duydum, koşa koşa geldim. Yani, gözümü açtım.",
  (ad: string) => `Emret${ad && ` ${ad}`}!`,
];
const UYKU_SOZU = `Ben biraz kestiriyorum. ${ASISTAN_ADI} dersen uyanırım.`;
const SELAM_ANAHTARI = "asistan-selam";
const SUSMA_MS = 1_400;
/** Tek seslendirmenin en çok karakteri */
const PARCA = 160;
const tanimaSinifi = () => {
  const w = window as unknown as { SpeechRecognition?: TanimaSinifi; webkitSpeechRecognition?: TanimaSinifi };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const yeniIstekId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, "0")).join("");
/** Chrome 15 saniyeyi aşan tek seslendirmeyi yarıda kesebiliyor; uzun metin cümle cümle, gerekirse virgülden bölünür. */
function okumaParcalari(mesaj: string): string[] {
  if (mesaj.length <= PARCA) return [mesaj];
  const bol = (metin: string, ayrac: RegExp) => metin.split(ayrac).filter(Boolean);
  const kisalar = bol(mesaj, /(?<=[.!?;:])\s+/).flatMap(c => (c.length > PARCA ? bol(c, /(?<=,)\s+/) : [c])).flatMap(c => (c.length > PARCA ? bol(c, /\s+/) : [c]));
  return kisalar.reduce<string[]>((liste, cumle) => {
    const son = liste[liste.length - 1];
    return son && son.length + cumle.length < PARCA ? [...liste.slice(0, -1), `${son} ${cumle}`] : [...liste, cumle];
  }, []);
}
const bekle = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export class AsistanOturumu {
  private gorunum: Gorunum = { durum: "dinliyor", duygu: "notr", mesaj: ILK_MESAJ, duyulan: "", yaziGerekli: false, adiBekliyor: false };
  private dinleyiciler = new Set<() => void>();
  private baglam: Baglam = {};
  private tanima: Tanima | null = null;
  private susmaSayaci: ReturnType<typeof setTimeout> | undefined;
  private sonSes = Date.now();
  /** Son dokunuş, adıyla sesleniş ya da stok işi */
  private sonIlgi = Date.now();
  private bitti = false;
  /** Her yeni istek ya da dokunuş artırır; eski konuşmanın devamı geçersiz kalır. */
  private sira = 0;
  private istekSuruyor = false;
  /** Mikrofon kullanılamıyor: yanıttan sonra dinlemeye dönmeye çalışıp mesajı ezme. */
  private mikrofonsuz = false;
  private acilmayan = 0;
  private uykuSayaci: ReturnType<typeof setTimeout> | undefined;
  /** Mikrofon açılınca söylenecek günün ilk selamı */
  private selam = "";
  private seslenis = 0;
  private uykuSozuSoylendi = false;
  private gecmis: SohbetSatiri[] = [];
  private sohbetSuruyor = false;

  constructor(private readonly kapandi: () => void, private readonly ad = "") {}

  // ── useSyncExternalStore arayüzü ──
  abone = (f: () => void) => { this.dinleyiciler.add(f); return () => { this.dinleyiciler.delete(f); }; };
  oku = () => this.gorunum;
  private goster(degisen: Partial<Gorunum>) {
    this.gorunum = { ...this.gorunum, ...degisen };
    this.dinleyiciler.forEach(f => f());
  }

  /** Dokunma olayının içinden çağrılmalı: iPhone mikrofonu ve sesi yalnızca o an açar. */
  baslat() {
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
    if (!this.bugunSelamladiMi()) this.selam = `Merhaba${this.ad && ` ${this.ad}`}! Ben ${ASISTAN_ADI}. Bugün nasılsın?`;
    this.uyan();
  }

  private bugunSelamladiMi(kaydet = false): boolean {
    const deger = `${this.ad}|${new Date().toLocaleDateString("tr-TR")}`;
    try {
      if (kaydet) localStorage.setItem(SELAM_ANAHTARI, deger);
      return localStorage.getItem(SELAM_ANAHTARI) === deger;
    } catch { return false; } // gizli sekmede depolama kapalı olabilir
  }

  /** Selam, mikrofon izni alındıktan sonra söylenir; izin penceresi dokunma anında açılmış olur. */
  private selamla() {
    const mesaj = this.selam;
    this.selam = "";
    this.bugunSelamladiMi(true);
    this.gecmis = [{ rol: "robot", metin: mesaj }];
    this.sohbetSuruyor = true;
    void this.konus({ mesaj, duygu: "soru", baglam: this.baglam });
  }

  /** Yalnızca adı söylendi. Bekleyen bir soru varsa onu yineler ki "evet" neye denildiği belli olsun. */
  private seslenildi() {
    this.sonIlgi = Date.now();
    const { stokId, miktar, onay, oneri, geriAlOnay, secim, okuma } = this.baglam;
    const soru = stokId || miktar || onay || oneri || geriAlOnay || secim ? this.gorunum.mesaj : okuma ? "Buradayım. Okumaya devam edeyim mi?" : "";
    void this.konus({ mesaj: soru || UYANMA_SOZLERI[this.seslenis++ % UYANMA_SOZLERI.length](this.ad), duygu: "soru", baglam: this.baglam });
  }

  uyan() {
    if (this.bitti) return;
    if (this.istekSuruyor) return this.goster({ durum: "dusunuyor" });
    this.sira++;
    this.sonSes = this.sonIlgi = Date.now();
    window.speechSynthesis?.cancel();
    if (this.gorunum.adiBekliyor || this.gorunum.durum === "uyuyor" || this.gorunum.durum === "durdu") this.goster({ mesaj: "Seni dinliyorum.", duygu: "notr", islem: undefined, kaynak: undefined });
    this.dinle();
  }

  sekmeGizlendi() {
    if (this.bitti) return;
    this.dinlemeyiBirak();
    window.speechSynthesis?.cancel();
    this.uyu("Ara verdim.");
  }

  /** Ekrana dönülünce yeniden adını bekler; gizliyken yapılan işin sonucu ekranda kalır. */
  sekmeGorundu() {
    if (this.bitti || this.istekSuruyor || this.gorunum.durum !== "uyuyor") return;
    this.adiniBekle();
  }

  /** "kaput": hemen susar ve kapanır; yarım kalan istek varsa sonucu yok sayılır, kayıt etkilenmez. */
  kapat() {
    if (this.bitti) return;
    this.bitti = true;
    clearTimeout(this.uykuSayaci);
    this.dinlemeyiBirak();
    window.speechSynthesis?.cancel();
    this.goster({ durum: "kapaniyor", mesaj: "", duyulan: "" });
    setTimeout(this.kapandi, 420);
  }

  barkodAc() {
    if (this.bitti || this.istekSuruyor) return;
    this.sira++;
    this.dinlemeyiBirak();
    window.speechSynthesis?.cancel();
    this.goster({ durum: "barkod", duygu: "notr", mesaj: "Barkodu çerçeveye getir.", duyulan: "", islem: undefined, kaynak: undefined });
  }

  barkodVazgec(mesaj = "Tamam, dinliyorum.") {
    if (this.gorunum.durum !== "barkod") return;
    this.goster({ mesaj });
    this.uyan();
  }

  barkodOkundu(barkod: string) {
    if (this.bitti || this.istekSuruyor) return;
    navigator.vibrate?.(60);
    void this.gonder([], barkod);
  }

  yaz(metin: string) {
    if (metin.trim() && !this.bitti && !this.istekSuruyor) this.isle([metin.trim()]);
  }

  // ── Dinleme ──
  private dinlemeyiBirak() {
    clearTimeout(this.susmaSayaci);
    const t = this.tanima;
    this.tanima = null;
    if (!t) return;
    t.onresult = t.onerror = t.onend = null;
    t.abort();
  }

  /** İlk uykuda nasıl uyandırılacağını sesli söyler. Mikrofon sözü bitince açılır, yoksa kendi adını duyup uyanır. */
  private async uykuyaDal() {
    if (!this.uykuSozuSoylendi) {
      this.uykuSozuSoylendi = true;
      const sira = ++this.sira;
      this.goster({ durum: "konusuyor", duygu: "notr", mesaj: UYKU_SOZU, duyulan: "", islem: undefined, kaynak: undefined });
      await this.seslendir(UYKU_SOZU);
      if (this.bitti || sira !== this.sira || this.gorunum.durum !== "konusuyor") return;
    }
    this.uyu("Uyuyorum.", true);
  }

  private uyu(mesaj: string, adiniBekle = false) {
    // Uyanınca duyulan "tamam", çoktan unutulmuş bir soruyu onaylamasın.
    this.baglam = this.baglam.son ? { son: this.baglam.son } : {};
    this.gecmis = [];
    this.sohbetSuruyor = false;
    this.goster({ durum: "uyuyor", duygu: "notr", mesaj, duyulan: "", adiBekliyor: false });
    if (adiniBekle) this.adiniBekle();
  }

  private adiniBekle() {
    if (document.hidden || this.mikrofonsuz || !tanimaSinifi()) return;
    // Ayrı sayaç: tarayıcı "bitti" olayını kaçırsa da mikrofon süresinde kapanır.
    clearTimeout(this.uykuSayaci);
    this.uykuSayaci = setTimeout(() => {
      if (!this.gorunum.adiBekliyor) return;
      this.dinlemeyiBirak();
      this.goster({ durum: "uyuyor", duyulan: "", adiBekliyor: false });
    }, AD_BEKLEME_MS);
    this.tanimayiBaslat(true);
  }

  private dinle() {
    this.dinlemeyiBirak();
    if (this.bitti) return;
    if (document.hidden) return this.uyu("Ara verdim.");
    if (!tanimaSinifi()) {
      this.mikrofonsuz = true;
      this.goster({ durum: "durdu", duygu: "uzgun", mesaj: "Bu tarayıcı sesi yazıya çeviremiyor. Chrome ya da Safari ile aç veya komutu yaz.", yaziGerekli: true });
      return;
    }
    if (Date.now() - this.sonSes > UYKU_MS || Date.now() - this.sonIlgi > SOHBET_MS) return void this.uykuyaDal();
    this.tanimayiBaslat(false);
  }

  /** Uykudayken yalnızca adı aranır: duyulan başka söz ekrana yazılmaz, sunucuya gitmez. */
  private tanimayiBaslat(uykuda: boolean) {
    const Sinif = tanimaSinifi();
    if (!Sinif) return;
    this.dinlemeyiBirak();
    const t = new Sinif();
    t.lang = "tr-TR"; t.continuous = false; t.interimResults = true; t.maxAlternatives = 5;
    let sonDuyulan = "", adaylar: string[] = [], hata = "";

    t.onstart = () => {
      this.acilmayan = 0;
      if (this.tanima === t && this.selam && !uykuda) this.selamla();
    };
    this.acilmayan++; // açılınca sıfırlanır
    t.onresult = e => {
      const parcalar = Array.from({ length: e.results.length }, (_, i) => e.results[i]);
      sonDuyulan = parcalar.map(r => r[0].transcript).join(" ").trim();
      if (!sonDuyulan) return;
      if (kapatmaKomutuMu(adsizSoz(sonDuyulan))) return this.kapat();
      if (!uykuda || adGeciyorMu(sonDuyulan)) {
        this.sonSes = Date.now();
        this.goster({ durum: "duyuyor", duyulan: uykuda ? ASISTAN_ADI : sonDuyulan });
      }
      const sonuncu = parcalar[parcalar.length - 1];
      if (sonuncu.isFinal) {
        // Diğer adaylar yalnızca tek parçalık sonuçta cümlenin tamamına karşılık gelir.
        adaylar = parcalar.length === 1 ? Array.from({ length: sonuncu.length }, (_, i) => sonuncu[i].transcript.trim()) : [sonDuyulan];
        t.stop();
      } else {
        // Safari bazen "bitti" demez; kısa sessizlikte cümleyi biz kapatırız.
        clearTimeout(this.susmaSayaci);
        this.susmaSayaci = setTimeout(() => t.stop(), SUSMA_MS);
      }
    };
    t.onerror = e => { hata = e.error; };
    t.onend = () => {
      if (this.tanima !== t) return;
      this.dinlemeyiBirak();
      // Hatayla kesilen söz yarım olabilir ("SF2 1…"); yalnızca tamamlanan cümle işlenir.
      const ifadeler = (adaylar.length ? adaylar : hata ? [] : [sonDuyulan]).filter(Boolean);
      if (!hata && !ifadeler.length && this.acilmayan >= ACILMAMA_SINIRI) { hata = "audio-capture"; this.acilmayan = 0; }
      if (uykuda) return this.uykudaDuyuldu(ifadeler, hata);
      if (ifadeler.length) return this.isle(ifadeler);
      this.mikrofonsuz = ["not-allowed", "service-not-allowed", "audio-capture"].includes(hata);
      if (hata === "not-allowed" || hata === "service-not-allowed")
        return this.goster({ durum: "durdu", duygu: "uzgun", mesaj: "Mikrofona izin yok. Tarayıcı ayarından izin verip yüzüme dokun ya da komutu yaz.", yaziGerekli: true });
      if (hata === "audio-capture")
        return this.goster({ durum: "durdu", duygu: "uzgun", mesaj: "Mikrofonu açamadım. Başka uygulama kullanıyor olabilir. Komutu yazabilirsin.", yaziGerekli: true });
      if (hata === "network") this.goster({ duygu: "uzgun", mesaj: "Ses tanıma için internete ulaşamıyorum. Yeniden deniyorum." });
      this.goster({ durum: "dinliyor", duyulan: "" });
      setTimeout(() => { if (!this.tanima && this.gorunum.durum === "dinliyor") this.dinle(); }, hata === "network" ? 3_000 : 250);
    };

    this.tanima = t;
    this.goster(uykuda ? { durum: "uyuyor", duyulan: "", adiBekliyor: true } : { durum: "dinliyor", duyulan: "", yaziGerekli: false, adiBekliyor: false });
    try { t.start(); } catch { this.tanima = null; this.uyu("Mikrofonu başlatamadım."); }
  }

  private uykudaDuyuldu(ifadeler: string[], hata: string) {
    // Adının geçmediği adaylar robota söylenmemiş sayılır, komut olarak kullanılmaz.
    const cagrilar = ifadeler.filter(adGeciyorMu);
    if (cagrilar.length) {
      this.sonSes = this.sonIlgi = Date.now();
      return adsizSoz(cagrilar[0]) ? this.isle(cagrilar.map(adsizSoz).filter(Boolean)) : this.seslenildi();
    }
    // iPhone, dokunmadan mikrofon açılmasını reddedebilir; o zaman yalnızca dokunuşla uyanır.
    const kapali = ["not-allowed", "service-not-allowed", "audio-capture"].includes(hata);
    this.goster({ durum: "uyuyor", duyulan: "", adiBekliyor: !kapali });
    if (!kapali) setTimeout(() => { if (!this.bitti && !this.tanima && this.gorunum.durum === "uyuyor" && this.gorunum.adiBekliyor) this.tanimayiBaslat(true); }, hata === "network" ? 3_000 : 400);
  }

  // ── Komutu işleme ──
  private isle(ifadeler: string[]) {
    const adsiz = ifadeler.map(adsizSoz);
    if (adsiz.some(kapatmaKomutuMu)) return this.kapat();
    if (barkodKomutuMu(adsiz[0])) return this.barkodAc();
    if (!adsiz[0]) return this.seslenildi();
    void this.gonder(ifadeler.slice(0, 5).map(i => i.slice(0, 300)));
  }

  private async gonder(ifadeler: string[], barkod?: string) {
    this.sira++;
    this.dinlemeyiBirak();
    window.speechSynthesis?.cancel();
    this.goster({ durum: "dusunuyor", duygu: "notr", duyulan: ifadeler[0] ?? "", islem: undefined, kaynak: undefined, adiBekliyor: false });
    const govde = JSON.stringify({ ifadeler, barkod, baglam: this.baglam, istekId: yeniIstekId(), sohbetSuruyor: this.sohbetSuruyor, gecmis: this.gecmis });
    this.istekSuruyor = true;
    const yanit = await this.sunucuyaSor(govde);
    this.istekSuruyor = false;
    if (this.bitti) return;
    this.baglam = yanit.baglam;
    this.sohbetSuruyor = Boolean(yanit.sohbet);
    if (!yanit.sohbet) this.sonIlgi = Date.now();
    if (yanit.sohbet) this.gecmis = [...this.gecmis, { rol: "kisi" as const, metin: ifadeler[0] }, { rol: "robot" as const, metin: yanit.mesaj }].slice(-GECMIS_SINIRI);
    await this.konus(yanit);
  }

  /** Aynı istekId ile bir kez yinelenir; sunucu aynı düşümü ikinci kez yazmaz. */
  private async sunucuyaSor(govde: string): Promise<Yanit> {
    for (let deneme = 0; deneme < 2; deneme++) {
      try {
        const cevap = await fetch("/api/asistan/komut", { method: "POST", headers: { "Content-Type": "application/json" }, body: govde, signal: AbortSignal.timeout(20_000) });
        const veri = await cevap.json();
        if (cevap.ok) return veri as Yanit;
        return { mesaj: veri.error || "Bir sorun oldu, tekrar söyle.", duygu: "uzgun", baglam: { son: this.baglam.son } };
      } catch {
        if (deneme === 0) await bekle(800);
      }
    }
    return { mesaj: "Sunucuya ulaşamadım. Kaydın düştüğünden emin değilim, tekrar söylemeden önce stoğu kontrol et.", duygu: "uzgun", baglam: { son: this.baglam.son } };
  }

  private async konus({ mesaj, duygu, islem, kaynak }: Yanit) {
    if (document.hidden) {
      this.uyu(islem ? mesaj : "Ara verdim. Komutu yeniden söylemen gerekiyor.");
      return this.goster({ duygu, islem, kaynak });
    }
    const sira = ++this.sira;
    this.dinlemeyiBirak();
    this.goster({ durum: "konusuyor", mesaj, duygu, islem, kaynak, adiBekliyor: false });
    if (duygu === "mutlu") navigator.vibrate?.([40, 60, 40]);
    await this.seslendir(mesaj);
    if (this.bitti || sira !== this.sira || this.gorunum.durum !== "konusuyor") return;
    if (this.mikrofonsuz) return this.goster({ durum: "durdu" });
    this.sonSes = Date.now();
    this.dinle();
  }

  /** Robot konuşurken dinlemez, yoksa kendi sesini komut sanır. */
  private seslendir(mesaj: string): Promise<void> {
    const ses = window.speechSynthesis;
    const okumaSuresi = 1_200 + mesaj.length * 45;
    if (!ses) return bekle(okumaSuresi);
    return new Promise(bitir => {
      const turkce = ses.getVoices().find(v => v.lang.toLowerCase().startsWith("tr"));
      const parcalar = okumaParcalari(mesaj).map(metin => {
        const u = new SpeechSynthesisUtterance(metin);
        u.lang = "tr-TR";
        if (turkce) u.voice = turkce;
        u.rate = 1.08;
        return u;
      });
      // iPhone bitiş olayını kaçırabiliyor; süre dolunca yine de dinlemeye dönülür.
      const sira = this.sira;
      const guvence = setTimeout(() => { if (sira === this.sira) ses.cancel(); bitir(); }, okumaSuresi * 2 + 2_000);
      const sonuncu = parcalar[parcalar.length - 1];
      sonuncu.onend = sonuncu.onerror = () => { clearTimeout(guvence); bitir(); };
      ses.cancel();
      parcalar.forEach(u => ses.speak(u));
    });
  }
}
