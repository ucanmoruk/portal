import { z } from "zod";
import { getPortalUser } from "@/lib/portalYetki";
import { crmSalesAiConfig } from "@/lib/crmSalesAi";
import { requestCrmOutput } from "@/lib/crmAi";
import { isCrmSameOrigin } from "@/lib/crmOrigin";
import { getUniqueRequestBySource, insertUniqueRequest } from "@/lib/uniqueTalepStore";
import { getCrmCatalog } from "@/lib/crmCatalog";
import { getCrmKnowledge } from "@/lib/crmKnowledgeStore";
import { WhatsAppCapture, WhatsAppSuggestion, WhatsAppDraft, WHATSAPP_SYSTEM, whatsAppPromptInput, whatsAppRequestValue, sameWhatsAppRequest } from "@/lib/whatsappAssistant";

export const runtime = "nodejs";
export const maxDuration = 120;
const aiInFlight = new Set<string>();
const headers = { "Cache-Control": "no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
export async function GET() {
  const user = await getPortalUser();
  if (!user?.can("iletisim.unique-talep")) return json({ error: "Unique Talep yetkisi ve açık Portal oturumu gerekli." }, user ? 403 : 401);
  return json({ ok: true, user: user.userName, destination: "Unique Talep" });
}
export async function POST(request: Request) {
  const user = await getPortalUser();
  if (!user?.can("iletisim.unique-talep")) return json({ error: "Unique Talep yetkisi ve açık Portal oturumu gerekli." }, user ? 403 : 401);
  // The extension bridges through a Portal tab; no CORS or reusable credential is exposed.
  // Behind the cPanel proxy request.url can be an internal http URL; accept the public Portal origin too.
  if (!request.headers.get("origin") || !isCrmSameOrigin(request)) return json({ error: "Geçersiz kaynak." }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "JSON içerik gerekli." }, 415);
  try {
    if (Number(request.headers.get("content-length") || 0) > 80000) return json({ error: "İçerik çok büyük." }, 413);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 80000) return json({ error: "İçerik çok büyük." }, 413);
    const input = JSON.parse(raw);
    if (input?.action === "suggest") {
      const body = WhatsAppSuggestion.parse(input);
      if (aiInFlight.has(user.userId)) return json({ error: "Önceki öneri hazırlanıyor. Lütfen bekleyin." }, 429);
      aiInFlight.add(user.userId);
      try {
        let config;
        try { config = await crmSalesAiConfig(); }
        catch { return json({ error: "Portal CRM yapay zekâ sağlayıcısı yapılandırılmamış. CRM ayarlarını kontrol edin; yerel karşılama şablonunu kullanabilirsiniz." }, 503); }
        // Knowledge and catalog improve the draft but are optional: a DB outage still yields a reply.
        const [knowledge, catalog] = await Promise.allSettled([getCrmKnowledge(), getCrmCatalog()]);
        const content = whatsAppPromptInput(body, {
          knowledge: knowledge.status === "fulfilled" ? knowledge.value.content : null,
          ...(catalog.status === "fulfilled" ? { services: catalog.value.services, packages: catalog.value.packages } : {}),
        });
        const result = await requestCrmOutput(config, WHATSAPP_SYSTEM, [{ role: "user", content }], WhatsAppDraft);
        return json({ reply: result.reply, missingInfo: result.missingInfo.map(v => v.trim().slice(0, 120)).filter(Boolean).slice(0, 6) });
      } catch (error) {
        // requestCrmOutput throws user-facing messages (HTTP status, validation, length); show those, hide anything else.
        const message = error instanceof Error ? error.message : "";
        const safe = /^(Claude|OpenAI) isteği başarısız \(HTTP \d{3}\)|^AI yanıtı (doğrulanamadı|uzunluk sınırına)/.test(message) ? ` ${message}` : "";
        console.error("[whatsapp-assistant] suggestion failed:", message);
        return json({ error: `Yanıt önerisi hazırlanamadı.${safe || " Sağlayıcı ayarlarını kontrol edip tekrar deneyin."}` }, 502);
      }
      finally { aiInFlight.delete(user.userId); }
    }
    const body = WhatsAppCapture.parse(input);
    const value = whatsAppRequestValue(body, user.userName);
    if (value.text.length > 12000) return json({ error: "Daha az mesaj seçin; talep açıklaması 12000 karakteri geçiyor." }, 400);
    const created = await insertUniqueRequest(value);
    const item = await getUniqueRequestBySource(value.source);
    if (!item) throw new Error("Kayıt okunamadı.");
    if (!sameWhatsAppRequest(item, value)) return json({ error: "Bu mesajlar daha önce farklı bilgilerle kaydedilmiş veya kayıt silinmiş. Unique Talep listesinden kontrol edin." }, 409);
    return json({ id: item.id, created, url: `/iletisim/unique-talep/${item.id}` }, created ? 201 : 200);
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: "Seçili mesajları, kişi/firma adını, e-postayı ve konuyu kontrol edin." }, 400);
    return json({ error: "Talep kaydedilemedi. Seçiminiz korunuyor; tekrar deneyebilirsiniz." }, 500);
  }
}
