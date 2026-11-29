import nodemailer from "nodemailer";
import { existsSync } from "node:fs";
import path from "node:path";
import { cosmoPool } from "@/lib/db";
import { getPortalUser } from "@/lib/portalYetki";
import { getAllSettings } from "@/lib/settings";
import { numuneWorkspaceSql } from "@/lib/numuneWorkspace";
import { buildNumuneBilgiMail, NUMUNE_KABUL_MAIL_FROM_DEFAULT } from "@/lib/numuneBilgiMail";
import { createKabulMailLog, ensureKabulMailLogTable, finishKabulMailLog } from "@/lib/numuneKabulMailLog";

export const runtime = "nodejs";
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const EMAIL_STRICT = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const extractEmails = (value: unknown) => (String(value ?? "").match(EMAIL) || []).map(e => e.toLowerCase());

type Authorized = { user: NonNullable<Awaited<ReturnType<typeof getPortalUser>>> };
async function authorize(): Promise<Authorized | Response> {
  const user = await getPortalUser();
  if (!user) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });
  if (!user.can("laboratuvar.numune-takip")) return Response.json({ error: "Bu işlem için yetkiniz yok." }, { status: 403 });
  return { user };
}

/** Evraktaki aktif numuneler, firma ve danışman (proje firması) bilgisi. */
async function loadEvrak(request: Request, evrakNo: string) {
  const pool = await cosmoPool;
  const samples = (await pool.request().input("evrak", evrakNo).query(`
    SELECT n.ID, n.Numune_Adi, n.Firma_ID, f.Firma_Adi, f.Mail
    FROM NKR n LEFT JOIN Firma f ON f.ID = n.Firma_ID
    WHERE n.Durum = 'Aktif' AND n.Evrak_No = @evrak AND ${numuneWorkspaceSql(request)}
    ORDER BY n.ID`)).recordset as { ID: number; Numune_Adi: string | null; Firma_ID: number | null; Firma_Adi: string | null; Mail: string | null }[];
  if (!samples.length) return null;
  const req = pool.request();
  const placeholders = samples.map((s, i) => { req.input(`id${i}`, s.ID); return `@id${i}`; }).join(",");
  const advisors = (await req.query(`
    SELECT DISTINCT pf.ID, pf.Firma_Adi, pf.Mail FROM NumuneDetay nd INNER JOIN Firma pf ON pf.ID = nd.ProjeID
    WHERE nd.RaporID IN (${placeholders}) AND nd.ProjeID IS NOT NULL`)).recordset as { ID: number; Firma_Adi: string | null; Mail: string | null }[];
  const recipients: { email: string; source: "firma" | "danisman" }[] = [];
  const seen = new Set<string>();
  for (const e of extractEmails(samples[0].Mail)) if (!seen.has(e)) { seen.add(e); recipients.push({ email: e, source: "firma" }); }
  for (const a of advisors) for (const e of extractEmails(a.Mail)) if (!seen.has(e)) { seen.add(e); recipients.push({ email: e, source: "danisman" }); }
  return {
    pool, samples, recipients,
    firmaAd: samples[0].Firma_Adi || "",
    danismanAd: advisors.map(a => a.Firma_Adi).filter(Boolean).join(", "),
    numuneAdlari: samples.map(s => (s.Numune_Adi || "").trim() || "—"),
  };
}

export async function GET(request: Request) {
  const auth = await authorize();
  if (auth instanceof Response) return auth;
  const evrakNo = (new URL(request.url).searchParams.get("evrakNo") || "").trim();
  if (!evrakNo || evrakNo.length > 100) return Response.json({ error: "Evrak no gerekli." }, { status: 400 });
  try {
    const data = await loadEvrak(request, evrakNo);
    if (!data) return Response.json({ error: "Evrak bulunamadı." }, { status: 404 });
    await ensureKabulMailLogTable(data.pool);
    const logs = (await data.pool.request().input("evrak", evrakNo).query(
      "SELECT TOP 5 GonderimTarihi, Alicilar, Durum, GonderenKullanici FROM NKR_KabulMailLog WHERE EvrakNo = @evrak ORDER BY ID DESC")).recordset;
    return Response.json({ evrakNo, firmaAd: data.firmaAd, danismanAd: data.danismanAd, recipients: data.recipients, numuneAdlari: data.numuneAdlari, gecmis: logs });
  } catch (e) {
    console.error("[bilgi-gonder GET]", e);
    return Response.json({ error: "Evrak bilgileri alınamadı." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authorize();
  if (auth instanceof Response) return auth;
  const body = await request.json().catch(() => null) as { evrakNo?: unknown; recipients?: unknown } | null;
  const evrakNo = typeof body?.evrakNo === "string" ? body.evrakNo.trim() : "";
  const recipients = Array.isArray(body?.recipients) ? [...new Set((body!.recipients as unknown[]).map(r => String(r).trim().toLowerCase()).filter(Boolean))] : [];
  if (!evrakNo || evrakNo.length > 100) return Response.json({ error: "Evrak no gerekli." }, { status: 400 });
  if (!recipients.length || recipients.length > 20 || recipients.some(r => r.length > 254 || !EMAIL_STRICT.test(r))) return Response.json({ error: "En az 1, en fazla 20 geçerli e-posta adresi girin." }, { status: 400 });

  const data = await loadEvrak(request, evrakNo).catch(() => null);
  if (!data) return Response.json({ error: "Evrak bulunamadı." }, { status: 404 });

  const cfg = await getAllSettings();
  const setting = (key: string, fallback = "") => cfg[key] || process.env[key] || fallback;
  const host = setting("MAIL_HOST").trim().replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "");
  const smtpUser = setting("MAIL_USER").trim(), pass = setting("MAIL_PASS");
  if (!host || !smtpUser || !pass) return Response.json({ error: "SMTP ayarları yapılmamış. Admin → Ayarlar bölümünü kontrol edin." }, { status: 503 });
  const from = setting("NUMUNE_KABUL_MAIL_FROM", NUMUNE_KABUL_MAIL_FROM_DEFAULT).trim();
  const konu = `Numune Kabul Bilgilendirmesi – Evrak No: ${evrakNo}`;
  const logId = await createKabulMailLog(data.pool, {
    nkrId: data.samples[0].ID, evrakNo, firmaAdi: data.firmaAd, numuneAdlari: data.numuneAdlari.join("\n"), alicilar: recipients.join(", "),
    konu, gonderen: from, gonderenKullanici: auth.user.userName || auth.user.userId,
  });
  const transporter = nodemailer.createTransport({ host, port: Number(setting("MAIL_PORT", "587")), secure: setting("MAIL_SECURE", "false") === "true", auth: { user: smtpUser, pass }, connectionTimeout: 15000, socketTimeout: 30000 });
  try {
    const content = buildNumuneBilgiMail(data.numuneAdlari);
    const logoPath = path.join(process.cwd(), "public", "unique-logo-wide.png");
    const info = await transporter.sendMail({ from, to: recipients, subject: konu, ...content, attachments: existsSync(logoPath) ? [{ filename: "unique-logo-wide.png", path: logoPath, cid: "unique-logo-wide" }] : [] });
    if (info.rejected?.length) {
      await finishKabulMailLog(data.pool, logId, "Başarısız", `Reddedilen alıcılar: ${info.rejected.join(", ")}`, info.messageId);
      return Response.json({ error: `Bazı alıcılar sunucu tarafından reddedildi: ${info.rejected.join(", ")}`, accepted: info.accepted, rejected: info.rejected }, { status: 502 });
    }
    await finishKabulMailLog(data.pool, logId, "Başarılı", null, info.messageId);
    return Response.json({ success: true, alicilar: recipients });
  } catch (e) {
    console.error("[bilgi-gonder POST]", e);
    await finishKabulMailLog(data.pool, logId, "Başarısız", e instanceof Error ? e.message : "Gönderilemedi").catch(() => {});
    return Response.json({ error: "Mail gönderilemedi. SMTP ayarlarını kontrol edin." }, { status: 502 });
  } finally { transporter.close(); }
}
