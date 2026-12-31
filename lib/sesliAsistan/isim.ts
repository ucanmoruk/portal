// Robotun adı. Değiştirmek için ikisini birlikte güncelle.
export const ASISTAN_ADI = "Boncuk";
/** Ses tanımanın adı yazabileceği biçimler (küçük harf, aksansız): boncuk, ponçuk, bonjuk, boncuğum… */
export const AD_KALIBI = /^[bmp]on[cj][ui]/;

/** "OĞUZHAN EKER" → "Oğuzhan" */
export function ilkAd(adSoyad?: string | null): string {
  const ad = (adSoyad ?? "").trim().split(/\s+/)[0] ?? "";
  return ad && ad[0].toLocaleUpperCase("tr") + ad.slice(1).toLocaleLowerCase("tr");
}
