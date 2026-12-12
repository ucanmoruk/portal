# Unique Portal WhatsApp Asistanı

Chrome / Edge Manifest V3 eklentisi. WhatsApp Web açık ve bağlı olmalıdır. Unique Talep yetkisi olan Portal hesabıyla aynı tarayıcı profilinde giriş yapın.

## Kurulum ve kullanım

1. Portal koduyla birlikte `/api/whatsapp-assistant` ve `/iletisim/whatsapp-asistan` sayfasını yayımlayın. AI işlemleri mevcut CRM sağlayıcı ayarlarını kullanır.
2. Bu klasörü veya Portal bağlantı sayfasındaki ZIP'i çıkarıp Chrome `chrome://extensions` / Edge `edge://extensions` → Geliştirici modu → Paketlenmemiş öğe yükle ile yükleyin.
3. `https://lab.uniqueanalyse.com/iletisim/whatsapp-asistan` sekmesini açın; giriş yapıp açık bırakın. WhatsApp Web'i yenileyin.
4. Sağ alttaki Unique Asistan → Portal bağlantısını kontrol et. Açık sohbetin yüklenmiş son 60 metin mesajı listelenir. İstenilenleri işaretleyin (en fazla 30 / toplam 9000 karakter).
5. Karşılama şablonu yereldir. Mesaj seçmeden Yanıt önerisi hazırla’ya basılırsa son giden mesajımızdan sonra gelen mesajlar yanıtlanır; sohbetteki son 40 mesaj (en fazla 12000 karakter) yalnız bağlam olarak gider. Sunucu CRM bilgi bankasını ve mesajla eşleşen aktif hizmetlerin metot/süre/akreditasyon bilgisini ekler; fiyat göndermez. Mesaja özel karşılama, kurumsal yanıt veya taslak düzenleme için Yanıt önerisi hazırla'ya basın. Anahtar eklentide saklanmaz.
6. Taslağı düzenleyin. Kopyalayabilir veya boş WhatsApp yazma alanına aktarabilirsiniz. Eklenti Gönder'e basmaz; son gönderimi WhatsApp içinde siz yaparsınız. Yazma alanı doluysa üzerine yazılmaz.
7. Firma/müşteri, yetkili, isteğe bağlı telefon/e-posta, konu ve türü kontrol edip seçili yazışmaları Unique Talep'e kaydedin. Öneri taslağı gönderilmiş mesaj sayılmaz. Gerçek gönderilen mesaj listede göründükten sonra seçilebilir.

## Veriler ve sınırlar

Eklenti yalnız WhatsApp Web ve Portal alan adlarına erişir. Çerez veya depolama izni istemez. Sohbetler/taslaklar yalnız sayfa belleğinde tutulur; yenilemede silinir. Sunucuya aktarım sadece öneri veya kayıt düğmesiyle yapılır. Ayrı bir AI onay kutusu yoktur (Portal’ın kendi CRM sağlayıcısı kullanılır); mesaj seçimi değişince taslak temizlenir, niyet yazmak taslağı silmez. Panel açıkken WhatsApp sayfası sola daraltılır ve panel sağda sabit durur (⇆ ile yüzer moda geçilir; 1000 px altındaki pencerelerde otomatik yüzer). İşlem sonuçları ilgili düğmenin altında da gösterilir. Seçili mesaj silinir/düzenlenirse eski taslak temizlenir. Bekleyen AI yanıtı farklı sohbete uygulanmaz.

Portal'a erişim bir Portal sekmesindeki içerik betiği üzerinden aynı kaynaklı HTTP isteğiyle gerçekleşir. Arka plan yalnız üç sabit işlemi iletir; keyfi URL veya dış web sayfası mesajı kabul etmez. Sunucu her işlemde oturum ve `iletisim.unique-talep` yetkisini doğrular. Eklenti mağazasına yükleme veya otomatik kurulum yapılmaz.

Kaydın source anahtarı sohbet + seçili mesaj kimlik/metinlerinden türetilir. Aynı seçim tekrarlandığında yeni kayıt açılmaz; farklı bilgilerle tekrar veya silinen kaydın geri açılması 409 ile durur. Farklı/örtüşen mesaj seçimleri ayrı talepler olabilir. Telefon, sohbet başlığından/eski kişi kimliğinden veya WhatsApp kişi bilgisinin telefon bölümünden otomatik doldurulur; kullanıcı düzenleyebilir. @lid kimlikleri ve grup katılımcılarının numaraları telefon olarak kullanılmaz. Elle değiştirilen alanın üzerine yazılmaz. Eksik e-posta uydurulmaz. Kayıtta kanal, kişi, telefon ve mesaj yönü/tarih etiketleri açıklamada saklanır. İlk durum Bekliyor; e-posta/teklif gönderilmez.

WhatsApp'ın genel DOM yapısını kullanır; özel WhatsApp API'lerine veya oturum bilgilerine erişmez. DOM değişiklikleri mesaj okumayı veya yazma alanına aktarmayı etkileyebilir. Kimlik okunamazsa işlem durur. Okunmuş/teslim edilmiş mesaj durumunu doğrulamaz. Ses, görsel, dosya, arşiv ve kapalı sohbetler işlenmez. Tüm hesabı arka planda taramaz.

## Geliştirme ve doğrulama

`node scripts/test-whatsapp-assistant.cjs` sentetik API/AI/veritabanı ve mesajlaşma testlerini çalıştırır. `node scripts/whatsapp-assistant-fixture.cjs` yerel, sentetik UI demosunu 4319 portunda açar. Demo gerçek WhatsApp bağlantısı değildir. `node scripts/package-whatsapp-extension.cjs` yalnız listelenen yedi dosyayı `public/downloads/portal-whatsapp-asistan.zip` içine paketler; her eklenti değişikliğinden sonra tekrar çalıştırın.

Yerel API testi için manifestteki Portal eşleşmesini ve background.js PORTAL sabitini aynı localhost adresine uyarlayan ayrı bir geliştirme kopyası kullanın; üretim paketi HTTPS Portal'a sabitlenmiştir.

## 0.2.0 düzeltmesi

Güncel WhatsApp Web’in `conv-msg-*` metin mesajları ve opak mesaj kimlikleri desteklenir. Mesaj yönü eski sınıflar, kuyruk, durum ve flex hizalamasından okunur. Alıntılar ve bağlantı önizlemeleri ayrı mesaj sayılmaz. Aynı adlı farklı sohbetlerde ortak mesaj kimliği yoksa seçim ve taslak sıfırlanır. `Yeniden tara` düğmesi mesajları yeniden okur. Panel açıkken eksik telefon bilgisi için kişi bilgisi açılır; kullanıcı o panelle etkileşmediyse okuma sonunda kapatılır.

DOM regresyon testi: `npm install --prefix /tmp/portal-whatsapp-dom-tests --no-audit --no-fund linkedom@0.18.15` ardından `NODE_PATH=/tmp/portal-whatsapp-dom-tests/node_modules node scripts/test-whatsapp-dom.cjs`. Sentetik mesajlar kullanılır.
