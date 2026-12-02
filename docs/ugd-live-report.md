# ÜGD canlı rapor kaydı ve çıktı

Canlı editör açıkken üstteki **Kaydet** ve alttaki **Raporu Kaydet** aynı HTML kaydını oluşturur. Ürün ve formül verileri bu işlemde yeniden yazılmaz. Başarısız kayıt başarı gibi gösterilmez; kayıt hatasında Yazdır işlemi de durur. Değişmemiş belgeyi Kaydet ardından Yazdır ile tekrar saklamak gerekmez.

HTML, `UGD_CanliRaporEdits.BodyHtml` içinde bir kez saklanır. Yeni `SectionsJson` kayıtları bölüm başlıkları ve JavaScript karakter aralıklarından oluşur; fotoğraf ve metinler burada tekrarlanmaz. Eski HTML içeren bölüm kayıtları okumada desteklenir. `/api/urunler/canli-rapor?compact=1` yeni istemciye bu aralıkları döndürür; parametresiz yanıt eski bölüm HTML formatını korur. Tarihçe kayıtları silinmez veya topluca dönüştürülmez.

Editör kaydedilmiş raporu güncel form ve formül verileriyle uzlaştırarak yükler. Formül ve PAO/raf ömrü girişlerinin ayrı içerik imzaları rapor başlığında tutulur. İlgili veri değişmediyse elle düzenlenen tablolar ve anlatım korunur; formül değiştiyse formül/koruyucu/alerjen/yönetmelik tabloları ve bileşen profilleri güncellenir. Süre alanları değiştiyse A.2.c.3 ve B.3 içindeki ilgili paragraflar yenilenir. Eski imzasız raporlar ilk güncel yüklemede uzlaştırılır. **Şablonu Yenile** kullanıcının açık isteğiyle güncel ürün/formül verilerinden yeni şablon oluşturur; bunun da kalıcı olması için kaydedilmesi gerekir.

PDF/Word üretiminde öncelik: istekteki düzenlenmiş HTML → kayıt/lisan/profil için son kaydedilmiş HTML → yeni şablon. Bu kural TR, EN ve CPSR için aynıdır. Rapor takipten çıktı ve imzalı ÜGD PDF de formun kayıt ID'siyle aynı kaydı kullanır. Güncel ürün verisi taşımayan eski çıktı çağrıları kayıtlı HTML’i aynen basabilir. Güncel ürün verisi gönderen çağrılarda giriş imzaları karşılaştırılır. Üst PDF İndir ve editör Yazdır düğmeleri aynı güncel form/formül/HTML yükünü gönderir; editördeki kaydedilmemiş son metin de çıktıdan önce saklanır. Başka sekmeye geçmek bu metni çıktıdan düşürmez. Her dil/profilin kaydı ayrıdır.

Doğrulama: `node scripts/test-ugd-live-editor.cjs`, `node scripts/test-ugd-live-report.cjs --pdf`, `node scripts/test-ugd-report.cjs`. Gerçek PDF testi yalnızca sentetik belge kullanır; veritabanı ve oturum bağımlılıkları taklittir. Mevcut müşteri raporları test amacıyla değiştirilmez.

## Formül analizi

`ANALİZİ BAŞLAT` katalog eşleştirmesini satır başına seri sorgularla değil üç toplu okumayla yapar. İstek en fazla 250 bileşen içerir. INCI/CAS eşleşmesi, yönetmelik numarası önceliği, NOAEL ve miktar normalizasyonu korunur. Eşleşmeyen bileşenler listeden düşürülmez.

Laboratuvar formülü en fazla 100 satırlık INSERT gruplarıyla tek transaction içinde değiştirilir; numune kilidi eşzamanlı kaydı sıraya alır. Formül değişimi ve rapor durum güncellemesi birlikte commit edilir; hata halinde eski formül korunur. İstemci eşleştirme/kayıt aşamalarını gösterir, çift başlatmayı engeller ve ağ bekleyişini eşleştirmede 90, kayıtta 45 saniyeyle sınırlar. Zaman aşımı sonucu belirsiz kayıtta kullanıcıya kayıt durumunu kontrol etmesi söylenir; metin otomatik temizlenmez.

Ek testler: `node scripts/test-ugd-formula-match.cjs` ve `node scripts/test-ugd-formula-ui.cjs`.

## PDF motoru

ÜGD çıktısı `lib/chromiumPdf.ts` ortak motorunu kullanır; bağımsız, 10 saniyelik eski Chrome başlatıcısı kaldırılmıştır. Aynı işlemde PDF işleri sıraya alınır, Chrome başlangıcı varsayılan 45 saniye beklenir ve geçici başlangıç zaman aşımı/kaynak limiti hatalarında temizlenip yeniden denenir. SIGTERM gönderilmiş olması işlemin kapandığı kabul edilmez; hâlâ çalışan Chrome gerekirse SIGKILL ile sonlandırılır. Başlık, altbilgi ve sayfa kenarları korunur; baskıdan önce fotoğraf ve yazı tiplerinin yüklenmesi beklenir. ÜGD API süre bütçesi 180 saniyedir.

Başlatma/sıralama/temizlik testi: `node scripts/test-chromium-startup.cjs`. Gerçek PDF testi: `node scripts/test-ugd-live-report.cjs --pdf`.


## Yönetmelik ve süre alanları

Yönetmelik eşleşmesi yalnız tam INCI adı veya katalogdaki tam yönetmelik referansıyla yapılır. Başka bir bileşen adının içinde geçen metin eşleşme sayılmaz. Rapor zenginleştirmesi eski satırdaki doğrulanmamış yönetmelik ayrıntılarını taşımak yerine yeniden doğrular. Raf ömrü ve PAO, sırasıyla `StabiliteRafOmruAy` ve `StabiliteAcilisAy` alanlarından TR/EN/CPSR için okunur; boş değer için 12 ay varsayılmaz.

Yeni regresyon testi: `node scripts/test-ugd-current-report.cjs --pdf`. Sentetik AQUA/GLYCERIN, gerçek yasaklı kayıt yerine açık bir yasaklı test bileşeni, eski yanlış eşleşme, 36 ay raf ömrü / 6 ay PAO, elle düzenlenen tablo ve anlatım korunması, güncel formül ve kaydedilmiş/istekte gelen rapor karşılaştırılır. Yerel Chrome ile üç dilde gerçek PDF üretilip metinleri kontrol edilir. Canlı 49205 kaydı test için değiştirilmez.
