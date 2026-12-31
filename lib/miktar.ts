/** Miktarı Türkçe yazımla okur: "2,5" ve "2.5" iki buçuk, "1.000" bindir. Geçersizse NaN döner. */
export function miktarOku(deger: string): number {
  const d = deger.trim();
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d{1,4})?$/.test(d)) return Number(d.replace(/\./g, "").replace(",", "."));
  return /^\d{1,7}([.,]\d{1,4})?$/.test(d) ? Number(d.replace(",", ".")) : Number.NaN;
}

export const miktarYaz = (sayi: number) => sayi.toLocaleString("tr-TR", { maximumFractionDigits: 4 });
