/** CRM sender signature; other modules retain their existing signatures. */
export function crmBusraSignatureHtml(logoSrc: string) {
  return `<div data-crm-signature="busra" style="font-family:Tahoma,Arial,sans-serif;font-size:10pt;line-height:1.5;color:#20242a"><p>Saygılarımla,</p><strong>Büşra Albayrak</strong><br><a href="mailto:busra@uniqueanalyse.com">busra@uniqueanalyse.com</a><br><a href="tel:+905408861627">+90 (540) 886 16 27</a><br><a href="https://www.uniqueanalyse.com">www.uniqueanalyse.com</a><br>Atatürk Mahallesi Hadımköy Yolu Cad. No:10 / 7 Esenyurt, İstanbul<br><img src="${logoSrc}" alt="UNIQUE ANALYSE" width="240" style="display:block;width:240px;max-width:100%;height:auto;margin-top:14px;border:0"></div>`;
}
