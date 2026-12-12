import Link from "next/link";
import { redirect } from "next/navigation";
import { getPortalUser } from "@/lib/portalYetki";

export const metadata = { title: "WhatsApp Asistanı" };
export default async function Page() {
  const user = await getPortalUser();
  if (!user) redirect("/login?callbackUrl=%2Filetisim%2Fwhatsapp-asistan");
  if (!user.can("iletisim.unique-talep")) redirect("/");
  return <main style={{ maxWidth: 820, margin: "32px auto", padding: 24, lineHeight: 1.7 }}>
    <p>UNIQUE ANALYSE · İLETİŞİM</p>
    <h1>WhatsApp Asistanı</h1>
    <p><strong>{user.userName}</strong> olarak Portal oturumunuz açık. Eklentinin bu oturumu kullanabilmesi için bu sekmeyi açık bırakın.</p>
    <h2>Kurulum</h2>
    <ol>
      <li><a href="/downloads/portal-whatsapp-asistan.zip" download>Eklenti paketini indirin</a> ve ZIP dosyasını bir klasöre çıkarın.</li>
      <li>Chrome veya Edge’in Uzantılar sayfasında Geliştirici modunu açın. “Paketlenmemiş öğe yükle” ile çıkardığınız klasörü seçin.</li>
      <li>WhatsApp Web’i yenileyin. Sağ alttaki “Unique Asistan” düğmesini açın ve “Portal bağlantısını kontrol et” ile bağlanın.</li>
    </ol>
    <h2>Mesajdan talebe</h2>
    <p>Açık sohbetteki görünür metin mesajlarından istediklerinizi seçin. Karşılama şablonunu kullanın, yanıt önerisi isteyin veya kendi taslağınızı kurumsal dile çevirin. Yanıtı düzenleyip WhatsApp yazma alanına aktarın; gönderimi WhatsApp’ın Gönder düğmesiyle tamamlayın.</p>
    <p>“Unique Talep’e kaydet” seçtiğiniz mesajları, girdiğiniz firma ve iletişim bilgileriyle Bekliyor durumunda kaydeder. E-posta zorunlu değildir. Henüz gönderilmemiş yanıt taslakları yazışma olarak kaydedilmez.</p>
    <p>Karşılama şablonu tarayıcıda hazırlanır. Yapay zekâ önerisi yalnız “Yanıt önerisi hazırla” düğmesine bastığınızda seçilen metinleri, bağlam için sohbette yüklü son mesajları (en fazla 40) ve taslağınızı Portal’daki CRM sağlayıcısına iletir. Öneri, CRM bilgi bankasındaki kuralları ve mesajla ilgili aktif hizmetlerin metot/süre bilgisini kullanır; fiyat yazmaz. Ekler, ses kayıtları ve kapalı sohbetler okunmaz. Sohbet değiştiğinde önceki seçim ve taslak temizlenir.</p>
    <p><Link href="/iletisim/unique-talep">Unique Talep listesini aç →</Link></p>
  </main>;
}
