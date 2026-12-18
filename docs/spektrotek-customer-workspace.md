# Spektrotek müşteri çalışma alanı

19 Aralık 2026 değişikliği. Müşteriler `RootTedarikci.Kimin IN ('Spektrotek','Semih')` ile sınırlanır; genel `/api/musteriler` listesi kapsam filtresi verilmediğinde bu iki grubu dışlar. Eski Semih etiketi okunabilir; yeni firmalar Spektrotek etiketiyle açılır.

Müşteri detay adresi `/laboratuvar/spektrotek/musteriler/{RootTedarikci.ID}`. Profil, genel bakış, talepler, teklifler, siparişler, servis raporları ve faturalar. Talep ve teklif kayıtları mevcut STalepListe/STeklifListe tablolarında; siparişler KYS'de; fatura mevcut fatura akışıyla oluşturulur. Fatura oluşturulduktan sonra sipariş eşleştirmesi ayrıca kaydedilir. Eşleştirme hatasında mevcut faturanın tekrar oluşturulmaması için kullanıcıya fatura numarasıyla hata gösterilir.

Yeni `SktCrmLink` tablosu cosmo havuzunda kaynak kimliğini müşteriye bağlar (`legacy:RootTedarikci.ID`, `kys:KysTalep.ID`). `SktCrmService` kalıcı servis raporlarını ve tekrar gönderim anahtarını tutar. Tablolar ilk kullanımda eklemeli oluşturulur.

“Talep firmalarını getir” mevcut STalepListe'nin firmalarını ve Spektrotek KYS kayıtlarını tarar. Spektrotek'e ait eski firma kimlikleri korunur. Genel listedeki bir firmaya bağlı eski Spektrotek talebi varsa firma Spektrotek kapsamına ayrı kopyalanır; genel firma ve eski talep değiştirilmez, bağlantı tablosu üzerinden müşteri geçmişine katılır. Vergi numarası; yoksa normalize edilmiş Türkçe firma unvanı eşleştirmede kullanılır. Ortak e-posta firmaları birleştirmez. Belirsiz eşleşmeler aktarılmaz.

Canlı mevcut veride ilk çalışmada 22 firma eklendi; 432 kaynak bağlantısı kuruldu. Yeniden çalıştırma: 0 eklenen, 0 yeni bağlantı, 0 çakışma. Root 408 ve Ozeco 188 firma sayıları korundu; Spektrotek 503 → 525. Kontrol edilen güncel KYS kayıtları 18 Aralık 2026'ya kadar uzanır. Eski STalepListe kaynağının son tarihi 21 Nisan 2026'dır; bu veri SRM'nin güncel tarayıcı oturumu olarak sunulmamalıdır.

## Güncel SRM aktarımı

Tarayıcı aracı kullanılamadı; ancak mevcut sunucu yapılandırmasıyla doğrudan eski MSSQL kaynağına salt okunur bağlantı kuruldu. Kaynakta 18 Aralık 2026'ya kadar 780 talep ve Spektrotek kapsamıyla/ilgili taleplerle seçilen 545 firma bulundu. `scripts/sync-srm-customers.cjs` kaynak kimliği + içerik özetiyle aktarır; kaynak veritabanına yazmaz. İlk önizleme `--apply` olmadan; uygulama `--apply` ile yapılır. Gizli değerler veya müşteri metinleri loglanmaz.

Bu aktarımda 39 yeni firma ve 89 yeni talep eklendi; 1 firma ve 5 talep güncellendi. 1191 kaynak kaydı aynı kaldı. Cosmo'daki `SktSrmImport` kaynak kimliği, hedef kimlik ve SHA-256 içerik özeti tutar; aynı kaynak yeniden gelince portalda sonradan yapılan değişikliklere dokunmaz. Genel listedeki Root/Ozeco firmalarına yazılmaz. Portal Spektrotek firma toplamı 564'tür. 780 talebin tümü müşteri kaydına bağlandı.

Eski kaynakta üç talep numarası ikişer kez kullanılmıştır. Talep numarası yerine kalıcı DB kimliğiyle upsert yapılır; bu kayıtlar otomatik birleştirilmez. Detay ve teklif bağlantılarında `db-{ID}` biçimi kullanılarak aynı numaralı talepler ayrıştırılır; eski numara bağlantıları desteklenir.

## Kontroller

- `node scripts/test-spektrotek-customers.cjs`: Türkçe unvan/vergi kimliği, çakışma ve ortak posta kutusu.
- `node scripts/test-spektrotek-customer-api.cjs`: oturum/firma/işlem yetkisi, origin, geçersiz ID ve müşteri kapsamı; canlı yazma yok.
- TypeScript ve değişen müşteri dosyalarının ESLint kontrolü.
- Gerçek veride tekrar import ve profil geçmişi: talep/teklif, faturalı sipariş ve tamamlanmış ürün satırları.
