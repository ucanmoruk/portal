/** SQL decimal strings keep their precision without displaying trailing zeroes. */
export function formatQuantity(value: unknown): string {
  const number = Number(value);
  return value == null || value === '' || !Number.isFinite(number) ? '—' : number.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 4 });
}
