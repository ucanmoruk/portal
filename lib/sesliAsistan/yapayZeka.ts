// Robotun yapay zekâ bağlantısı: önce Claude, o yanıt vermezse OpenAI. İkisi de olmazsa null döner;
// çağıran hazır söze ya da dokümanı aynen okumaya geçer, robot hiçbir zaman susmaz.
import { z } from "zod";
import { claudeSchema, crmAiConfig, requestCrmOutput } from "@/lib/crmAi";

export type Baglanti = { config?: typeof crmAiConfig; fetcher?: typeof fetch };
type Soru<T extends z.ZodType> = { kullaniciId: string; kurallar: string; icerik: string; sema: T; sureMs: number };

const SAGLAYICILAR = ["anthropic", "openai"] as const;
/** Ortak AI ayarları CRM'in uzun işleri içindir; robotun modeli ASISTAN_AI_MODEL ile değişir. */
const MODELLER = { anthropic: "claude-opus-5-6", openai: "gpt-4.1-mini" };
const SAATLIK_SINIR = 60;
// Kredi, anahtar ya da model hatası (HTTP 4xx) kendiliğinden düzelmez; her sözde yeniden denenip bekletilmez.
const HATA_MOLASI_MS = 5 * 60_000;
/** Yanıt vermeyen sağlayıcı kişiyi her sözde aynı süre bekletmesin. */
const YAVASLIK_MOLASI_MS = 60_000;
const molalar = new Map<string, number>();

// Açık unutulan mikrofon ortam sesiyle sürekli istek göndermesin.
const kullanim = new Map<string, { bas: number; adet: number }>();
function sinirDoldu(kullaniciId: string): boolean {
  const simdi = Date.now(), k = kullanim.get(kullaniciId);
  const yeni = !k || simdi - k.bas > 3_600_000 ? { bas: simdi, adet: 1 } : { ...k, adet: k.adet + 1 };
  kullanim.set(kullaniciId, yeni);
  return yeni.adet > SAATLIK_SINIR;
}

function modelSec(saglayici: keyof typeof MODELLER): string {
  const istenen = process.env.ASISTAN_AI_MODEL?.trim();
  return istenen && istenen.startsWith("claude") === (saglayici === "anthropic") ? istenen : MODELLER[saglayici];
}

async function claudeSor<T extends z.ZodType>(apiKey: string, model: string, { kurallar, icerik, sema }: Soru<T>, fetcher: typeof fetch, signal: AbortSignal): Promise<z.infer<T>> {
  // Güvenlik süzgeci mikrobiyoloji metnine takılırsa istek sunucuda başka modelle sürdürülür.
  const yedekli = /^claude-(opus-5|fable-5|sonnet-5-[56])/.test(model);
  const cevap = await fetcher("https://api.anthropic.com/v1/messages", {
    method: "POST", signal,
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "Content-Type": "application/json", ...(yedekli && { "anthropic-beta": "server-side-fallback-2026-07-01" }) },
    body: JSON.stringify({
      model, max_tokens: 4096, system: kurallar, messages: [{ role: "user", content: icerik }], ...(yedekli && { fallbacks: "default" }),
      output_config: { effort: "low", format: { type: "json_schema", schema: claudeSchema(z.toJSONSchema(sema)) } },
    }),
  });
  if (!cevap.ok) throw new Error(`HTTP ${cevap.status}`);
  const veri = await cevap.json() as { stop_reason: string; content: { type: string; text?: string }[] };
  // Reddedilen ya da yarım kalan yanıt da HTTP 200 ile gelir.
  if (veri.stop_reason !== "end_turn") throw new Error(`yanıt tamamlanmadı (${veri.stop_reason})`);
  return sema.parse(JSON.parse(veri.content.filter(c => c.type === "text").map(c => c.text).join("")));
}

export async function yapayZekayaSor<T extends z.ZodType>(soru: Soru<T>, { config = crmAiConfig, fetcher = fetch }: Baglanti = {}): Promise<z.infer<T> | null> {
  if (sinirDoldu(soru.kullaniciId)) return null;
  const hazir = SAGLAYICILAR.flatMap(saglayici => {
    const model = modelSec(saglayici), ad = `${saglayici}/${model}`;
    if (Date.now() < (molalar.get(ad) ?? 0)) return [];
    try { return [{ saglayici, model, ad, apiKey: config({ ...process.env, CRM_AI_PROVIDER: saglayici }).apiKey }]; } catch { return []; } // anahtar tanımlı değil
  });
  const tumSure = AbortSignal.timeout(soru.sureMs);
  for (const [i, { saglayici, model, ad, apiKey }] of hazir.entries()) {
    // İlki takılırsa ötekine de süre kalmalı.
    const signal = i < hazir.length - 1 ? AbortSignal.any([tumSure, AbortSignal.timeout(soru.sureMs * 0.6)]) : tumSure;
    try {
      if (saglayici === "anthropic") return await claudeSor(apiKey, model, soru, fetcher, signal);
      return await requestCrmOutput({ provider: saglayici, apiKey, model }, soru.kurallar, [{ role: "user", content: soru.icerik }], soru.sema,
        // store: false → söz ve doküman metni OpenAI'ın yanıt geçmişinde saklanmaz.
        (url, secenek) => fetcher(url, { ...secenek, body: JSON.stringify({ ...JSON.parse(String(secenek?.body)), store: false }), signal }));
    } catch (hata) {
      const neden = (hata instanceof Error ? hata.message : String(hata)).replaceAll(apiKey, "***");
      if (/HTTP 4\d\d/.test(neden)) molalar.set(ad, Date.now() + HATA_MOLASI_MS);
      else if (signal.aborted) molalar.set(ad, Date.now() + YAVASLIK_MOLASI_MS);
      console.error(`Sesli asistan yapay zekâ yanıtı alınamadı (${ad}):`, neden);
    }
  }
  return null;
}

/** Emoji ve biçimlendirmeyi atar; uzun yanıtı cümle sonundan keser. */
export function sesliMetin(yanit: string, azami: number): string {
  const sade = yanit.replace(/[*_#`~]/g, "").replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu, "").replace(/\s+/g, " ").trim();
  if (sade.length <= azami) return sade;
  const kisa = sade.slice(0, azami);
  return kisa.slice(0, Math.max(kisa.lastIndexOf(". "), kisa.lastIndexOf("! "), kisa.lastIndexOf("? ")) + 1) || kisa;
}
