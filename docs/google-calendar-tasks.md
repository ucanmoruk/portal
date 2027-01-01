# Google / iPhone görev takvimi

> Not: Bağlantı bölümü (Bağla / Şimdi eşitle / Bağlantıyı kes) 2027-01-02'de Takvim ekranından kaldırıldı. Sunucu tarafı duruyor; aşağıdaki düğme adımlarının şu an ekranda karşılığı yoktur.

Portal kullanıcıları kendi Google hesaplarını İç iletişim > Görevler > Takvim bölümünden bağlar. Her hesapta ayrı bir **Portal Görevler** takvimi oluşturulur. Kullanıcının kişisel/ana takvimi okunmaz. iPhone'da Google hesabını Takvim hesaplarına ekleyip Portal Görevler takvimini görünür ve yeni etkinlik için hedef takvim seçin. iCloud takvimi doğrudan bağlanmaz.

## Kurulum

1. Google Cloud projesinde Google Calendar API'yi etkinleştirin.
2. OAuth consent ekranını ve **Web application** istemcisini oluşturun. Kapsam: `https://www.googleapis.com/auth/calendar.app.created` (yalnızca uygulamanın oluşturduğu takvimler). Test modunda kullanıcıları test kullanıcıları listesine ekleyin; sürekli kullanım için OAuth uygulamasının yayın durumunu/Google gerekliliklerini tamamlayın.
3. Authorized redirect URI: `https://PORTAL-ADRESI/api/kys/iletisim/takvim/callback`. Yerelde `http://localhost:3000/api/kys/iletisim/takvim/callback` ayrı kaydedilebilir.
4. `.env.example` içindeki `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, `GOOGLE_CALENDAR_ENCRYPTION_KEY` ve doğru `NEXTAUTH_URL` değerlerini sunucu ortamına ekleyin. Şifreleme anahtarı en az 32 karakter olmalı ve kalıcı tutulmalı; değişirse hesapların yeniden bağlanması gerekir. Secretları tarayıcıya açmayın.
5. Sunucuyu yeniden başlatın. Her kullanıcı Google / iPhone Takvim’e bağla düğmesinden kendi hesabıyla izin versin, ardından Şimdi eşitle düğmesini kullansın.

Kalıcı Node.js sunucusunda production instrumentation çalışanı yaklaşık iki dakikada bir eşitler. Serverless veya zamanlayıcının çalışmadığı ortamlarda harici zamanlayıcıyı iki dakikada bir `POST /api/kys/iletisim/takvim/cron`, `Authorization: Bearer GOOGLE_CALENDAR_CRON_SECRET` ile çağıracak şekilde kurun. Geliştirmede Şimdi eşitle kullanılabilir. Cron secret boşsa uç nokta kapalıdır. Background eşitleme her turda kullanıcının portal bölüm yetkisini tekrar kontrol eder.

## Davranış

- Portalda kullanıcıya görünen görevler ayrı Google takviminde etkinlik olur; duyurular ve mesajlar aktarılmaz.
- Bu Google takvimine Google veya iPhone'dan eklenen etkinlikler kendisine atanmış **Rutin / Başladı** görevleri oluşturur. Başlık ve açıklama alınır, boşsa varsayılan metin kullanılır.
- Portal tarih bazlı çalışır: portal görevleri tüm gün etkinliğidir. Saatli Google etkinlikleri İstanbul günlerine dönüştürülür; gün aralığı değişmedikçe Google'daki saatler korunur.
- Yeni etkinlik tarama aralığı son bir yıl ile önümüzdeki iki yıldır. Tekrarlı etkinliklerin bu aralıktaki her tekrarı ayrı görevdir. Daha önce bağlanmış kayıtlar aralık dışında da izlenir. Bir taramada 5000 etkinlik sınırı aşılırsa kısmi aktarım yapılmadan hata gösterilir.
- Başlık/açıklama/tarih güncellemeleri iki yönde gider. Takvimden görev ataması, kategori veya tamamlanma durumu taklit edilemez. Başkasının atadığı görevin ayrıntılarını yalnızca atayan düzenleyebilir; bağlı kişinin takvim değişikliği portal verileriyle geri düzeltilir.
- Aynı eşitleme turunda iki taraf da değişmişse portal önceliklidir. ETag koşulu Google'da eşitleme sırasında yapılan değişikliği ezmeyi engeller; sonraki tur tekrar dener.
- Google'dan etkinliğin silinmesi görevi **Tamamlandı** yapar; görev geçmişi silinmez. Portalda silinen görev Google'dan kaldırılır. Portalda tamamlanmış görev takvimde kalır ve `portalStatus` özel özelliğiyle işaretlenir.
- Bağlantıyı kesmek mevcut Google takvimini veya portal görevlerini silmez; bundan sonraki eşitleme durur. Google hesabının güvenlik ekranından uygulama izni ayrıca kaldırılabilir. Bağlantıyı kestikten sonra yeniden bağlanınca yeni bir Portal Görevler takvimi açılır.
- Refresh token AES-256-GCM ile sunucuda şifreli saklanır. OAuth state, oturum kullanıcısı ve PKCE doğrulanır. Her kullanıcı için veritabanı lease kilidi paralel eşitlemeyi engeller. Deterministik Google etkinlik ID'leri ve benzersiz içe aktarma anahtarları tekrar denemelerde kayıt çoğalmasını önler.

## Mesajlar

Konuşmanın her katılımcısı **Tamamlandı** düğmesini kullanabilir. Durum tüm katılımcılarda görünür, Tamamlandı filtresiyle bulunur ve yanıt bekleyen bildirimlerinden çıkar. Yeni yanıt geldiğinde konuşma tekrar Aktif olur. Arşiv kişiye özeldir ve bu durumdan bağımsızdır.

## Doğrulama

`node scripts/test-kys-calendar.cjs` gerçek HTTP/DB servislerine bağlanmadan tarih eşlemesini, mesaj durumunu ve takvim eşitleme akışlarını taklit servislerle sınar. Canlı kabul: iki kullanıcıyla yetkileri kontrol edin; bir hesabı bağlayın; portal ve iPhone'dan görev ekleyip değiştirin; iki tekrar eşitlemede kopya oluşmadığını, silme/tamamlama ve bağlantı kesme davranışını doğrulayın. OAuth hesap izni olmadan canlı Google uçtan uca testi yapılamaz.

Resmi kaynaklar: [OAuth web-server / offline erişim](https://developers.google.com/identity/protocols/oauth2/web-server), [Calendar kapsamları](https://developers.google.com/workspace/calendar/api/auth), [Etkinlik ekleme](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert).
