import { invoiceAccounts } from "./invoiceMailContent";
import { normalizeParaBirimi } from "./tcmbRates";

export const issuerName = "UNIQUE ANALİZ BELGELENDİRME ve DANIŞMANLIK HİZMETLERİ LTD. ŞTİ.";
export const issuerAddress = "Atatürk Mah. Hadımköy Yolu Cad. No:10 İç Kapı No:7 Esenyurt / İstanbul, Türkiye";

export interface BankaBilgi {
  banka: string;
  iban: string;
  paraBirimi: string;
  hesapSahibi: string;
  hesapSahibiAdresi?: string;
  swift?: string;
  bankaAdresi?: string;
  sube?: string;
}

// https://www.denizbank.com/odemeler/transfer · https://www.denizbank.com/iletisim
const denizBank = {
  banka: "DenizBank A.Ş.",
  swift: "DENITRIS",
  bankaAdresi: "Büyükdere Cad. No:141, 34394 Esentepe / İstanbul, Türkiye",
};

export function loadBankaBilgileri(raw = process.env.PROFORMA_BANKA_JSON): BankaBilgi[] {
  if (!raw?.trim()) {
    return invoiceAccounts.map(({ iban, paraBirimi }) => ({
      ...denizBank, iban, paraBirimi, hesapSahibi: issuerName, hesapSahibiAdresi: issuerAddress,
    }));
  }
  try {
    const accounts = JSON.parse(raw);
    if (!Array.isArray(accounts)) throw new Error();
    return accounts.map((account: BankaBilgi) => {
      const iban = account.iban.replace(/\s/g, "").toUpperCase();
      const currency = normalizeParaBirimi(account.paraBirimi);
      const known = invoiceAccounts.find(a => a.iban.replace(/\s/g, "") === iban);
      const isDeniz = /^TR\d{2}00134/.test(iban) && /den[iİ]z\s*bank/i.test(account.banka);
      if (!iban || !account.banka?.trim() || !account.paraBirimi?.trim() ||
          (known && known.paraBirimi !== currency)) throw new Error();
      const hesapSahibi = account.hesapSahibi?.trim() || (known ? issuerName : "");
      return {
        ...account, hesapSahibi, paraBirimi: currency,
        hesapSahibiAdresi: account.hesapSahibiAdresi || (hesapSahibi === issuerName ? issuerAddress : undefined),
        swift: account.swift?.trim() || (isDeniz ? denizBank.swift : undefined),
        bankaAdresi: account.bankaAdresi || (isDeniz ? denizBank.bankaAdresi : undefined),
      };
    });
  } catch {
    // Never substitute a different account when an explicit override is invalid.
    console.warn("Proforma banka bilgileri geçersiz. PROFORMA_BANKA_JSON ayarını kontrol edin.");
    return [];
  }
}
