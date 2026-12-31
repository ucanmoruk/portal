export const KYS_STOCK_SOURCES = ["Unique", "Root", "Spektrotek"] as const;

/** Kullanıcıya olduğu gibi gösterilebilecek hata; diğer hata metinleri istemciye gönderilmez. */
export class StokGirdiHatasi extends Error {}

export function kysStockSource(value: unknown, materialType?: unknown): string {
  const source = value == null ? (materialType === "Spektrotek" ? "Spektrotek" : "Unique") : String(value).trim();
  if (!KYS_STOCK_SOURCES.some(item => item === source)) throw new StokGirdiHatasi("Geçersiz stok kaynağı.");
  return source;
}
