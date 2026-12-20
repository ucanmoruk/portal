import poolPromise, { cosmoPool } from '@/lib/db';
import { customerAliases } from './customerAliases';
import { companyKey, taxKey } from './customerIdentity';

export function openInvoiceAmount(total: unknown, paid: unknown, allocated: unknown, status: string): number {
  if (['Ödendi', 'İptal'].includes(status)) return 0;
  return Math.round(Math.max(0, Number(total || 0) - Number(paid || 0) - Number(allocated || 0)) * 100) / 100;
}

/** Same payment/status/allocation rules as the general customer ledger; identities come from Spektrotek links. */
export async function readCustomerBalances(): Promise<Map<number, number | null>> {
  const root = await poolPromise, crm = await cosmoPool;
  const [companies, aliases, invoices, links, payments] = await Promise.all([
    root.request().query("SELECT ID,Ad,VergiNo FROM RootTedarikci WHERE Kimin IN ('Spektrotek','Semih')"),
    customerAliases(),
    crm.request().query(`SELECT f.ID,f.FirmaAdManuel,f.FaturaFirmaID,firm.Firma_Adi,firm.Vergi_No,f.Toplam,f.Odenen_Tutar,
      ISNULL((SELECT SUM(d.Tutar) FROM FirmaCariOdemeDagitim d WHERE d.FaturaID=f.ID),0) AS Allocated,
      COALESCE((SELECT TOP 1 o.Odeme_Durumu FROM Odeme o WHERE o.Fatura_ID=f.ID AND ISNULL(o.Odeme_Durumu,'')<>'Proforma' ORDER BY o.ID DESC),
        (SELECT TOP 1 o.Odeme_Durumu FROM Odeme o WHERE o.Evrak_No=f.ProformaNo AND o.Fatura_ID IS NULL AND ISNULL(o.Odeme_Durumu,'')<>'Proforma' ORDER BY o.ID DESC),'Ödeme Bekliyor') AS PaymentStatus
      FROM Fatura f LEFT JOIN Firma firm ON firm.ID=f.FaturaFirmaID
      WHERE f.Durum='Aktif' AND f.Kaynak='Spektrotek'`),
    crm.request().query(`SELECT l.CustomerID,t.SiparisFaturaID FROM SktCrmLink l JOIN KysTalep t ON l.SourceKey=CONCAT('kys:',t.ID)
      WHERE t.Seri='Spektrotek' AND t.TalepTuru='Sipariş' AND t.Durum<>'Silindi' AND t.SiparisFaturaID IS NOT NULL`),
    crm.request().query(`SELECT co.FirmaID,firm.Firma_Adi,firm.Vergi_No,
      SUM(CASE WHEN co.Tip='Gelen Ödeme' THEN CASE WHEN ISNULL(co.Tutar,0)-ISNULL((SELECT SUM(d.Tutar) FROM FirmaCariOdemeDagitim d WHERE d.OdemeID=co.ID),0)>0
        THEN ISNULL(co.Tutar,0)-ISNULL((SELECT SUM(d.Tutar) FROM FirmaCariOdemeDagitim d WHERE d.OdemeID=co.ID),0) ELSE 0 END ELSE 0 END) AS Incoming,
      SUM(CASE WHEN co.Tip='Giden Ödeme' THEN ISNULL(co.Tutar,0) ELSE 0 END) AS Outgoing
      FROM FirmaCariOdeme co JOIN Firma firm ON firm.ID=co.FirmaID WHERE ISNULL(co.ParaBirimi,'TRY') IN ('TRY','TL')
      GROUP BY co.FirmaID,firm.Firma_Adi,firm.Vergi_No`),
  ]);
  const aliasMap = new Map(aliases.map(alias => [Number(alias.SourceID), Number(alias.TargetID)]));
  function canonical(id: number) { const seen = new Set<number>(); while (aliasMap.has(id)) { if (seen.has(id)) throw new Error('Döngüsel müşteri bağlantısı.'); seen.add(id); id = aliasMap.get(id)!; } return id; }
  const balances = new Map<number, number | null>(companies.recordset.map(row => [canonical(Number(row.ID)), 0]));
  function match(name: unknown, tax: unknown): number[] {
    const key = companyKey(String(name || '')), taxId = taxKey(String(tax || ''));
    let found = taxId ? companies.recordset.filter(row => taxKey(String(row.VergiNo || '')) === taxId) : [];
    if (!found.length && key) found = companies.recordset.filter(row => companyKey(String(row.Ad || '')) === key && (!taxId || !taxKey(String(row.VergiNo || '')) || taxKey(String(row.VergiNo || '')) === taxId));
    return [...new Set(found.map(row => canonical(Number(row.ID))))];
  }
  const invoiceOwners = new Map<number, Set<number>>();
  for (const link of links.recordset) {
    const owner = canonical(Number(link.CustomerID)); if (!balances.has(owner)) continue;
    const id = Number(link.SiparisFaturaID); if (!invoiceOwners.has(id)) invoiceOwners.set(id, new Set()); invoiceOwners.get(id)!.add(owner);
  }
  const ledgerOwners = new Map<number, Set<number>>();
  function add(owners: number[], amount: number) {
    if (owners.length > 1) { for (const owner of owners) balances.set(owner, null); return; }
    if (owners.length === 1 && balances.get(owners[0]) !== null) balances.set(owners[0], (balances.get(owners[0]) || 0) + amount);
  }
  for (const invoice of invoices.recordset) {
    const owners = invoiceOwners.has(Number(invoice.ID)) ? [...invoiceOwners.get(Number(invoice.ID))!] : match(invoice.FirmaAdManuel || invoice.Firma_Adi, invoice.Vergi_No);
    add(owners, openInvoiceAmount(invoice.Toplam, invoice.Odenen_Tutar, invoice.Allocated, invoice.PaymentStatus));
    if (Number(invoice.FaturaFirmaID)) {
      const id = Number(invoice.FaturaFirmaID); if (!ledgerOwners.has(id)) ledgerOwners.set(id, new Set()); for (const owner of owners) ledgerOwners.get(id)!.add(owner);
    }
  }
  for (const payment of payments.recordset) {
    const owners = ledgerOwners.has(Number(payment.FirmaID)) ? [...ledgerOwners.get(Number(payment.FirmaID))!] : match(payment.Firma_Adi, payment.Vergi_No);
    add(owners, Number(payment.Outgoing || 0) - Number(payment.Incoming || 0));
  }
  for (const [id, amount] of balances) if (amount !== null) balances.set(id, Math.round(amount * 100) / 100);
  return balances;
}
