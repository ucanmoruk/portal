/** Company identity is tenant-local. A shared e-mail never merges two companies. */
export function companyKey(value: string) {
  return value.normalize('NFKC').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]/gu, '');
}
export function taxKey(value: string) { return value.replace(/\D/g, ''); }
export function findCompany<T extends { id: string; name: string; taxNumber?: string }>(rows: T[], name: string, taxNumber = '') {
  const tax = taxKey(taxNumber);
  const matches = rows.filter(row => tax ? taxKey(row.taxNumber || '') === tax : companyKey(row.name) === companyKey(name));
  if (matches.length > 1) throw new Error('Birden fazla firma eşleşti. Kayıtları kontrol edin.');
  return matches[0];
}
