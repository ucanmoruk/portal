# Spektrotek servis raporları

Müşteri detayındaki **Servis raporu oluştur** düğmesiyle tarih, cihaz/model, seri numarası, teknisyen, servis türü, işlem sonucu, bildirilen arıza, yapılan işlemler, parçalar, müşteri yetkilisi, servis yeri, öneriler ve sonraki servis tarihi girilir. Tarih, cihaz ve yapılan işlemler zorunludur. Kayıttan sonra rapor açılır ve müşteri içindeki Servis raporları listesi güncellenir.

**PDF aç / indir**, kayıtlı verilerden Spektrotek talep formuyla aynı marka bilgileriyle PDF üretir. **Mail gönder**, birden fazla alıcı, CC, konu ve mesajla aynı PDF'yi ekler. Alıcı adresleri virgül, noktalı virgül veya boşlukla ayrılabilir; alıcı ve CC için ayrı ayrı en fazla 10 adres kabul edilir.

SMTP: `SPEKTROTEK_MAIL_HOST`, `SPEKTROTEK_MAIL_PORT`, `SPEKTROTEK_MAIL_SECURE`, `SPEKTROTEK_MAIL_USER`, `SPEKTROTEK_MAIL_PASS`, `SPEKTROTEK_MAIL_FROM`; yoksa mevcut `MAIL_*` ayarları kullanılır. Ayarlar veritabanından veya sunucu ortamından okunur. Gönderen için ayar yoksa SMTP kullanıcı adresi kullanılır. Özel SMTP ayarı zorunlu değildir.

Kayıt ve gönderim anahtarları yeniden denemelerde mükerrer rapor/mail oluşmasını önler. SMTP başladıktan sonra hata veya kısmi kabul olursa geçmişte **Belirsiz** görünür; yeniden göndermeden önce posta kutusu/SMTP kayıtları kontrol edilmelidir. Gönderildi durumu SMTP'nin bütün alıcıları kabul ettiğini belirtir, nihai teslim veya okundu garantisi değildir. İşlem ortasında sunucu kapanırsa Hazırlanıyor/Gönderiliyor durumları otomatik tekrar gönderilmez.

Gerekli yetkiler: `spektrotek.musteriler`, `spektrotek.servis` ve Spektrotek firma erişimi. PDF ve mail API'leri de bu yetkileri sunucuda kontrol eder. Yazma istekleri cPanel HTTPS/iç HTTP proxy ayrımını destekleyen kaynak kontrolü kullanır; yabancı/cross-site kaynaklar reddedilir.

İlk kullanımda mevcut SktCrmService tablosuna DetailsJson eklenir, mail geçmişi için SktCrmServiceMail oluşturulur. Eski raporlar desteklenir. cPanel paketi Chromium girdilerini ve Spektrotek logosunu içerir.

Doğrulama: `node scripts/test-spektrotek-service.cjs`, `node scripts/test-spektrotek-customer-api.cjs`, TypeScript ve ESLint. SMTP başarı, tekrar istek, belirsiz gönderim ve PDF hatası kontrollü taklitlerle test edilir; gerçek alıcılara test maili gönderilmez. Tarayıcıda geçici kayıtla kaydet/aç/liste/PDF akışı doğrulandı ve test kaydı temizlendi. Tek ve üç sayfalık örnek PDF çıktıları görsel olarak kontrol edildi.
