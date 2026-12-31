export type QuoteLanguage = "tr" | "en";

export function quoteVatRate(value: unknown): number {
  if (value == null || String(value).trim() === "") return 20;
  const rate = Number(value);
  return Number.isFinite(rate) && rate >= 0 && rate <= 100 ? rate : 20;
}

export function quoteLanguage(value: unknown): QuoteLanguage {
  return String(value || "").toLowerCase() === "en" ? "en" : "tr";
}

const english: Record<string, string> = {
  "FİYAT TEKLİFİ": "PRICE QUOTATION",
  "Fiyat Teklifimiz": "Our Quotation",
  "Referans No:": "Reference No:",
  "Sayın,": "Dear Sir or Madam,",
  "Hizmet teklifimiz aşağıdaki gibidir.": "Please find our quotation for the requested services below.",
  "Açıklama": "Description", "Adet": "Quantity", "Birim Fiyat": "Unit Price", "Toplam Fiyat": "Total Price",
  "Uygulanan parametreler:": "Included parameters:",
  "Henüz hizmet satırı eklenmedi.": "No services have been added yet.",
  "Toplam:": "Total:", "Ara Toplam:": "Subtotal:", "İskonto": "Discount", "KDV": "VAT", "Genel Toplam:": "Grand Total:",
  "TL Karşılığı:": "TRY Equivalent:", "Notlar:": "Notes:",
  "Teklifimizin geçerlilik süresi 30 gündür.": "This quotation is valid for 30 days.",
  "“*” işaretli analizler TÜRKAK tarafından TS EN ISO/IEC 17025'e göre akreditasyon kapsamımızda yer almaktadır.": "Tests marked with an asterisk (*) are within our scope of accreditation by TÜRKAK in accordance with TS EN ISO/IEC 17025.",
  "Numune gönderimi kargo ile yapıldığında, kargo ücreti göndericiye aittir.": "Shipping costs for samples sent by courier are payable by the sender.",
  "İkinci dilde rapor ve/veya eksik bilgi sebebi ile revize rapor ücreti 10,00 $ + KDV şeklindedir.": "The fee for a report in a second language and/or a revised report due to missing information is USD 10.00 plus VAT.",
  "ONAYLAYAN": "APPROVED BY", "Kaşe / İmza": "Stamp / Signature", "Teklifi Hazırlayan": "Prepared by",
  "✓ E-İmzalıdır": "✓ Electronically signed", "Yayın Tarihi:": "Issue Date:", "Sayfa:": "Page:",
  "Onaylıyorum": "Accept Quotation",
  "TEKLİF ONAYI": "QUOTATION APPROVAL", "Teklif Onayi": "Quotation Approval",
  "Teklif daha önce reddedildi": "This quotation has already been declined",
  "Teklif daha önce onaylandı": "This quotation has already been approved",
  "Karar verilmiş": "Decision already recorded",
  "Bu teklif için karar daha önce verilmiş ve kayıt altına alınmıştır. Aynı bağlantı tekrar kullanılamaz.": "A decision for this quotation has already been recorded. This link cannot be used again.",
  "Karar:": "Decision:", "Tarih:": "Date:", "Firma:": "Company:", "Yetkili:": "Contact:", "Durum:": "Status:",
  "Sorularınız için bize iletişim adresinden ulaşabilirsiniz.": "Please contact us if you have any questions.",
  "Gecersiz baglanti": "Invalid link", "Gecersiz teklif": "Invalid quotation",
  "Gecersiz teklif baglantisi.": "Invalid quotation link.", "Teklif bulunamadi": "Quotation not found", "Teklif bulunamadi.": "Quotation not found.",
  "Bağlantı geçersiz veya süresi dolmuş": "This link is invalid or has expired",
  "Güvenlik nedeniyle teklif bilgileri yalnızca size gönderilen onay bağlantısı ile görüntülenebilir.": "For security reasons, quotation details are available only through the approval link sent to you.",
  "Sayin,": "Dear Sir or Madam,",
  "Bu teklif icin onay verebilir veya revizyon/red talebinizi aciklama ile iletebilirsiniz.": "You may accept this quotation or submit a request for revision or rejection with an explanation.",
  "ONAYLIYORUM": "ACCEPT QUOTATION", "RED / REVIZYON TALEBI": "DECLINE / REQUEST REVISION",
  "Red / revizyon aciklamasi": "Reason for rejection or revision",
  "Bu islem IP, tarih ve firma bilgisi ile kayit altina alinir.": "This action is recorded together with your IP address, date and company details.",
  "Yayin Tarihi:": "Issue Date:", "Talep alindi": "Request received", "Teklif onaylandı": "Quotation approved",
  "Red / revizyon talebiniz kayit altına alındı ve bize iletildi.": "Your request for rejection or revision has been recorded and sent to us.",
  "Teşekkür ederiz. Teklif onayınız kayıt altına alındı ve bize iletildi.": "Thank you. Your quotation approval has been recorded and sent to us.",
  "referanslı teklif icin işleminiz tamamlandı.": "Your action for this quotation has been completed.",
  "Açıklama:": "Explanation:", "Onaylandı": "Approved", "Reddedildi": "Declined", "Taslak": "Draft", "Onay Bekleniyor": "Awaiting Approval", "Gönderildi": "Sent",
};

export function quoteText(language: QuoteLanguage, text: string): string {
  return language === "en" ? english[text] || text : text;
}

export function quoteNumber(value: unknown, language: QuoteLanguage): string {
  const number = Number.parseFloat(String(value ?? ""));
  return (Number.isFinite(number) ? number : 0).toLocaleString(language === "en" ? "en-GB" : "tr-TR", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
}

export function quotePercent(value: number, language: QuoteLanguage): string {
  return language === "en" ? `${value}%` : `%${value}`;
}

export function quotePaymentTerms(company: string, language: QuoteLanguage): string {
  return language === "en"
    ? `Fees for the analyses and services must be paid in advance by the customer. Reports are sent to the customer after payment has been received. In the event of non-payment, ${company} reserves the right to withhold the commencement of analysis services or delivery of the analysis report until payment is received.`
    : `Yapılacak analizlere ve hizmetlere ait ücretler, müşteri tarafından peşin olarak ödenir. Rapor, ödeme yapıldıktan sonra müşteriye gönderilir. Ödemenin yapılmaması halinde, ${company} ödeme yapılıncaya kadar analiz hizmetlerine başlamama veya analiz raporunu müşteriye iletmeme hakkına sahiptir.`;
}

export function quoteAcceptanceTerms(company: string, language: QuoteLanguage): string {
  return language === "en"
    ? `By approving this quotation, we irrevocably declare and undertake that we accept the performance of the services provided by ${company} in accordance with the terms set out on all pages of this form, together with the applicable prices and payment terms.`
    : `İşbu teklifi onaylayarak ${company} tarafından verilecek olan hizmetlerin, bu formun bütün sayfalarında yer alan şartlara uygun olarak gerçekleştirilmesini ve bu hizmetler karşılığında uygulanacak fiyat ve ödeme koşullarını gayri kabili rücu olarak kabul ettiğimizi beyan ve taahhüt ederiz.`;
}

export function localizeQuoteRows<T extends { HizmetAdi: string | null; Metot?: string | null; HizmetAdiEn?: string | null; MetotEn?: string | null }>(rows: T[], language: QuoteLanguage): T[] {
  return language === "tr" ? rows : rows.map(row => ({
    ...row,
    HizmetAdi: row.HizmetAdiEn?.trim() || row.HizmetAdi,
    Metot: row.MetotEn?.trim() || row.Metot,
  }));
}
