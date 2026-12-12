import { crmAiConfig } from "@/lib/crmAi";
import { getAllSettings } from "@/lib/settings";

export async function crmSalesAiConfig() {
  // The administrator's saved choice (CRM → AI ayarları) wins over the server
  // environment, so the provider can be switched (e.g. OpenAI → Claude) without
  // editing cPanel. Server environment variables remain the fallback.
  let settings: Record<string, string | undefined> = {};
  try { settings = await getAllSettings(); } catch { /* database unavailable: fall back to environment */ }
  const saved = settings.CRM_SALES_AI_PROVIDER;
  if (saved === "anthropic" || saved === "openai") {
    const key = saved === "anthropic" ? settings.CRM_SALES_ANTHROPIC_API_KEY : settings.CRM_SALES_OPENAI_API_KEY;
    const modelEnv = saved === "anthropic" ? "ANTHROPIC_MODEL" : "OPENAI_MODEL";
    if (key) {
      // Only the saved provider's credentials: never mix in the server's other key.
      const env: NodeJS.ProcessEnv = { NODE_ENV: process.env.NODE_ENV, CRM_AI_PROVIDER: saved };
      env[saved === "anthropic" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY"] = key;
      env[modelEnv] = settings.CRM_SALES_AI_MODEL || process.env[modelEnv];
      return crmAiConfig(env);
    }
  }
  try { return crmAiConfig(); } catch { /* optional saved configuration fallback */ }
  const provider = saved || process.env.CRM_AI_PROVIDER || (process.env.ANTHROPIC_API_KEY ? "anthropic" : "openai");
  const env: NodeJS.ProcessEnv = { ...process.env, CRM_AI_PROVIDER: provider };
  if (provider === "anthropic") {
    env.ANTHROPIC_API_KEY = settings.CRM_SALES_ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY;
    env.ANTHROPIC_MODEL = settings.CRM_SALES_AI_MODEL || env.ANTHROPIC_MODEL;
  } else {
    env.OPENAI_API_KEY = settings.CRM_SALES_OPENAI_API_KEY || env.OPENAI_API_KEY;
    env.OPENAI_MODEL = settings.CRM_SALES_AI_MODEL || env.OPENAI_MODEL;
  }
  return crmAiConfig(env);
}
