import { z } from "zod";

const percentage = z.coerce.number().min(0).max(100);
// Same fields as the standard quote editor. The request owns company and quote IDs.
export const UniqueQuoteDraft = z.object({
  musteriId: z.coerce.number().int().positive(),
  kisaAciklama: z.string().trim().max(500).default("Fiyat teklifimiz"),
  teklifKonusu: z.string().trim().max(500).default("Fiyat teklifimiz"),
  notlar: z.string().max(16000).default(""),
  kdvOran: percentage.default(20),
  genelIskonto: percentage.default(0),
  satirlar: z.array(z.object({
    hizmetId: z.coerce.number().int().positive().nullable(),
    hizmetAdi: z.string().trim().min(1).max(500),
    adet: z.coerce.number().int().min(1).max(100000),
    fiyat: z.coerce.number().min(0).max(1000000000),
    paraBirimi: z.enum(["TRY", "USD", "EUR"]),
    iskonto: percentage.default(0),
    metot: z.string().max(500).default(""), akreditasyon: z.string().max(100).default(""),
    notlar: z.string().max(500).default(""),
    paketGrup: z.string().max(64).nullable().optional(), paketAdi: z.string().max(300).nullable().optional(),
  })).min(1).max(300),
});
