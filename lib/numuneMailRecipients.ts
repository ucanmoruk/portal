import { numuneWorkspaceSql } from "@/lib/numuneWorkspace";
import type { cosmoPool } from "@/lib/db";

type Pool = Awaited<typeof cosmoPool>;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
export const EMAIL_STRICT = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
export const extractEmails = (value: unknown) => (String(value ?? "").match(EMAIL) || []).map(e => e.toLowerCase());

export type MailRecipient = { email: string; source: "firma" | "danisman" };
export type NkrMailGroup = { firmaId: number | null; firmaAd: string; danismanAd: string; recipients: MailRecipient[]; nkrIds: number[]; numuneAdlari: string[] };

/** NKR kayıtlarını firmaya göre gruplar; alıcılar = firma e-postası + danışman (NumuneDetay.ProjeID firması) e-postası. */
export async function loadNkrMailGroups(pool: Pool, request: Request, nkrIds: number[]): Promise<NkrMailGroup[]> {
  if (!nkrIds.length) return [];
  const req = pool.request();
  const ph = nkrIds.map((id, i) => { req.input(`id${i}`, id); return `@id${i}`; }).join(",");
  const samples = (await req.query(`
    SELECT n.ID, n.Numune_Adi, n.Firma_ID, f.Firma_Adi, f.Mail FROM NKR n LEFT JOIN Firma f ON f.ID = n.Firma_ID
    WHERE n.Durum = 'Aktif' AND n.ID IN (${ph}) AND ${numuneWorkspaceSql(request)} ORDER BY n.ID`)).recordset as { ID: number; Numune_Adi: string | null; Firma_ID: number | null; Firma_Adi: string | null; Mail: string | null }[];
  if (!samples.length) return [];
  const req2 = pool.request();
  const ph2 = samples.map((s, i) => { req2.input(`id${i}`, s.ID); return `@id${i}`; }).join(",");
  const advisors = (await req2.query(`
    SELECT DISTINCT nd.RaporID, pf.ID, pf.Firma_Adi, pf.Mail FROM NumuneDetay nd INNER JOIN Firma pf ON pf.ID = nd.ProjeID
    WHERE nd.RaporID IN (${ph2}) AND nd.ProjeID IS NOT NULL`)).recordset as { RaporID: number; ID: number; Firma_Adi: string | null; Mail: string | null }[];
  const byFirma = new Map<string, typeof samples>();
  for (const s of samples) { const key = String(s.Firma_ID ?? `x${s.ID}`); byFirma.set(key, [...(byFirma.get(key) || []), s]); }
  return [...byFirma.values()].map(list => {
    const ids = new Set(list.map(s => s.ID));
    const adv = advisors.filter(a => ids.has(a.RaporID));
    const seen = new Set<string>(), recipients: MailRecipient[] = [];
    for (const e of extractEmails(list[0].Mail)) if (!seen.has(e)) { seen.add(e); recipients.push({ email: e, source: "firma" }); }
    for (const a of adv) for (const e of extractEmails(a.Mail)) if (!seen.has(e)) { seen.add(e); recipients.push({ email: e, source: "danisman" }); }
    return {
      firmaId: list[0].Firma_ID, firmaAd: list[0].Firma_Adi || "Firma", recipients, nkrIds: list.map(s => s.ID),
      danismanAd: [...new Set(adv.map(a => a.Firma_Adi).filter(Boolean))].join(", "),
      numuneAdlari: [...new Set(list.map(s => (s.Numune_Adi || "").trim() || "—"))],
    };
  });
}
