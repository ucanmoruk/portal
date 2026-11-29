import nodemailer from "nodemailer";
import { existsSync } from "node:fs";
import path from "node:path";
import { cosmoPool } from "@/lib/db";
import { getPortalUser } from "@/lib/portalYetki";
import { getAllSettings } from "@/lib/settings";
import { buildRaporPortalMail, NUMUNE_KABUL_MAIL_FROM_DEFAULT } from "@/lib/numuneBilgiMail";
import { EMAIL_STRICT, loadNkrMailGroups } from "@/lib/numuneMailRecipients";
import { createRaporMailLogEntries, updateRaporMailLog } from "@/lib/raporMailLog";

export const runtime = "nodejs";
const LOG_FORMAT = "Portal bilgilendirmesi";

async function authorize() {
  const user = await getPortalUser();
  if (!user) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });
  if (!user.can("laboratuvar.rapor-takip")) return Response.json({ error: "Bu işlem için yetkiniz yok." }, { status: 403 });
  return user;
}
const parseIds = (value: unknown) => [...new Set((Array.isArray(value) ? value : []).map(Number).filter(n => Number.isSafeInteger(n) && n > 0))];

/** Yalnızca portalda yayınlanmış (NKR_RaporOnay.Durum='Yayınlandı') numuneler için bilgi maili gönderilebilir. */
async function publishedOnly(pool: Awaited<typeof cosmoPool>, ids: number[]) {
  if (!ids.length) return [];
  const req = pool.request();
  const ph = ids.map((id, i) => { req.input(`id${i}`, id); return `@id${i}`; }).join(",");
  const rows = (await req.query(`SELECT DISTINCT NkrID FROM NKR_RaporOnay WHERE NkrID IN (${ph}) AND Durum = N'Yayınlandı'`)).recordset as { NkrID: number }[];
  const ok = new Set(rows.map(r => Number(r.NkrID)));
  return ids.filter(id => ok.has(id));
}

export async function GET(request: Request) {
  const user = await authorize();
  if (user instanceof Response) return user;
  const ids = parseIds((new URL(request.url).searchParams.get("nkrIds") || "").split(","));
  if (!ids.length || ids.length > 200) return Response.json({ error: "1–200 rapor gerekli." }, { status: 400 });
  try {
    const pool = await cosmoPool;
    const groups = await loadNkrMailGroups(pool, request, await publishedOnly(pool, ids));
    if (!groups.length) return Response.json({ error: "Yayınlanmış numune bulunamadı." }, { status: 404 });
    return Response.json({ groups });
  } catch (e) {
    console.error("[portal-bilgi GET]", e);
    return Response.json({ error: "Alıcı bilgileri alınamadı." }, { status: 500 });
  }
}

type GroupBody = { nkrIds?: unknown; recipients?: unknown };
export async function POST(request: Request) {
  const user = await authorize();
  if (user instanceof Response) return user;
  const body = await request.json().catch(() => null) as { groups?: GroupBody[] } | null;
  const input = Array.isArray(body?.groups) ? body!.groups.slice(0, 50) : [];
  const parsed = input.map(g => ({ nkrIds: parseIds(g.nkrIds), recipients: [...new Set((Array.isArray(g.recipients) ? g.recipients : []).map(r => String(r).trim().toLowerCase()).filter(Boolean))] }));
  if (!parsed.length || parsed.some(g => !g.nkrIds.length || !g.recipients.length || g.recipients.length > 20 || g.recipients.some(r => r.length > 254 || !EMAIL_STRICT.test(r)))) {
    return Response.json({ error: "Her grup için en az 1, en fazla 20 geçerli e-posta adresi girin." }, { status: 400 });
  }
  const cfg = await getAllSettings();
  const setting = (key: string, fallback = "") => cfg[key] || process.env[key] || fallback;
  const host = setting("MAIL_HOST").trim().replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "");
  const smtpUser = setting("MAIL_USER").trim(), pass = setting("MAIL_PASS");
  if (!host || !smtpUser || !pass) return Response.json({ error: "SMTP ayarları yapılmamış. Admin → Ayarlar bölümünü kontrol edin." }, { status: 503 });
  const from = setting("NUMUNE_KABUL_MAIL_FROM", NUMUNE_KABUL_MAIL_FROM_DEFAULT).trim();
  const logoPath = path.join(process.cwd(), "public", "unique-logo-wide.png");
  const pool = await cosmoPool;
  const transporter = nodemailer.createTransport({ host, port: Number(setting("MAIL_PORT", "587")), secure: setting("MAIL_SECURE", "false") === "true", auth: { user: smtpUser, pass }, connectionTimeout: 15000, socketTimeout: 30000 });
  const results: { firmaAd: string; ok: boolean; error?: string; alicilar: string[] }[] = [];
  try {
    for (const g of parsed) {
      const [group] = await loadNkrMailGroups(pool, request, await publishedOnly(pool, g.nkrIds));
      if (!group) { results.push({ firmaAd: "—", ok: false, error: "Yayınlanmış numune bulunamadı.", alicilar: g.recipients }); continue; }
      const logs = await createRaporMailLogEntries(pool, group.nkrIds.map(nkrId => ({ nkrId, raporFormati: LOG_FORMAT, mailAdresi: g.recipients.join(", "), gonderen: user.userName })));
      const logIds = logs.map(l => l.logId);
      try {
        const info = await transporter.sendMail({ from, to: g.recipients, subject: "Test Raporlarınız Müşteri Portalında", ...buildRaporPortalMail(group.numuneAdlari), attachments: existsSync(logoPath) ? [{ filename: "unique-logo-wide.png", path: logoPath, cid: "unique-logo-wide" }] : [] });
        if (info.rejected?.length) {
          await updateRaporMailLog(pool, logIds, "Başarısız", `Reddedilen alıcılar: ${info.rejected.join(", ")}`, info.messageId);
          results.push({ firmaAd: group.firmaAd, ok: false, error: `Reddedilen alıcılar: ${info.rejected.join(", ")}`, alicilar: g.recipients });
        } else {
          await updateRaporMailLog(pool, logIds, "Başarılı", null, info.messageId);
          results.push({ firmaAd: group.firmaAd, ok: true, alicilar: g.recipients });
        }
      } catch (e) {
        console.error("[portal-bilgi POST]", e);
        await updateRaporMailLog(pool, logIds, "Başarısız", e instanceof Error ? e.message : "Gönderilemedi").catch(() => {});
        results.push({ firmaAd: group.firmaAd, ok: false, error: "Mail gönderilemedi. SMTP ayarlarını kontrol edin.", alicilar: g.recipients });
      }
    }
  } finally { transporter.close(); }
  const failed = results.filter(r => !r.ok);
  return Response.json({ success: failed.length === 0, results }, { status: failed.length === results.length ? 502 : 200 });
}
