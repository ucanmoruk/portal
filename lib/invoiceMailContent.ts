export const invoiceMailMessage = "Sayın Yetkili,\n\nAldığınız hizmet ile ilgili tarafınıza yansıtılan fatura bilgileriniz aşağıda yer almaktadır.";

export const invoiceAccounts = [
  { paraBirimi: "TRY", symbol: "₺", iban: "TR29 0013 4000 0267 7028 4000 01" },
  { paraBirimi: "USD", symbol: "$", iban: "TR02 0013 4000 0267 7028 4000 02" },
  { paraBirimi: "EUR", symbol: "€", iban: "TR72 0013 4000 0267 7028 4000 03" },
];

export const invoiceMailClosing = [
  "Yanlışlık olduğunu düşünüyorsanız lütfen müşteri temsilciniz ile iletişime geçiniz.",
  "Ödeme için banka bilgilerimiz:\n\n" + invoiceAccounts.map(a => `Denizbank (${a.symbol}): ${a.iban}`).join("\n"),
];
