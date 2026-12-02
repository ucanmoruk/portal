import { getPortalUser } from "@/lib/portalYetki";
import { isCrmSameOrigin } from "@/lib/crmOrigin";
import { crmSalesSignatureHtml } from "@/lib/crmMailer";
import { setSetting } from "@/lib/settings";
import { CRM_EMAIL_LIMIT, emailHasContent, sanitizeCrmEmailHtml } from "@/lib/crmEmail";

export async function GET() {
  const user = await getPortalUser();
  if (!user?.can("iletisim.crm")) return Response.json({ error: "CRM erişim yetkiniz yok." }, { status: user ? 403 : 401 });
  return Response.json({ html: await crmSalesSignatureHtml(), canEdit: user.can("iletisim.crm.mail-gonder") });
}
export async function POST(request: Request) {
  const user = await getPortalUser();
  if (!user?.can("iletisim.crm") || !user.can("iletisim.crm.mail-gonder")) return Response.json({ error: "İmza düzenleme yetkiniz yok." }, { status: user ? 403 : 401 });
  if (!isCrmSameOrigin(request)) return Response.json({ error: "Geçersiz kaynak." }, { status: 403 });
  try {
    const raw = await request.text();
    if (raw.length > 2_000_000) return Response.json({ error: "İmza çok büyük." }, { status: 413 });
    const body = JSON.parse(raw);
    if (typeof body.html !== "string" || body.html.length > CRM_EMAIL_LIMIT) return Response.json({ error: "Geçerli imza içeriği girin." }, { status: 400 });
    const html = sanitizeCrmEmailHtml(body.html);
    if (!emailHasContent(html)) return Response.json({ error: "İmza boş olamaz." }, { status: 400 });
    await setSetting("CRM_MAIL_SIGNATURE_HTML", html);
    return Response.json({ html });
  } catch { return Response.json({ error: "İmza kaydedilemedi." }, { status: 500 }); }
}
