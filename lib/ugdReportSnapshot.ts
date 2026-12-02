import { createHash } from "node:crypto";
import { refreshUgdReportHtml } from "@/lib/ugdReportRefresh";
import { parseUgdNumber } from "@/lib/ugdCalculations";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => [key, canonical(value)]));
  return value;
}
export function reportInputSignatures(form: Record<string, unknown>, rows: unknown[]) {
  const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
  const value = (v: unknown) => String(v ?? "").trim();
  const formula = rows.map(item => {
    const row = item as Record<string, unknown>;
    return { name: value(row.INCIName || row.inputName).toUpperCase(), id: value(row.cosingId ?? row.HammaddeID), amount: parseUgdNumber(row.inputAmount ?? row.Miktar ?? row.miktar), dap: parseUgdNumber(row.dap ?? row.DaP, 100), noael: value(row.noael ?? row.Noael).replace(",", "."), regulation: [row.Regulation, row.YonetmelikNo, row.YonetmelikUrunTipi, row.Maks, row.Diger, row.Etiket].map(value) };
  });
  return { formula: hash({ version: 2, rows: formula, A: parseUgdNumber(form.A), FirmaID: value(form.FirmaID) }), durations: hash({ version: 2, shelf: value(form.StabiliteRafOmruAy), pao: value(form.StabiliteAcilisAy) }) };
}
export function stampUgdReport(html: string, form: Record<string, unknown>, rows: unknown[]) {
  const signatures = reportInputSignatures(form, rows);
  const tags = Object.entries(signatures).map(([key, signature]) => `<meta name="ugd-${key}-signature" content="${signature}">`).join("");
  return html.replace(/<meta\b[^>]*name="ugd-(?:formula|durations)-signature"[^>]*>/gi, "").replace(/<head\b[^>]*>/i, open => open + tags);
}
/** Manual HTML remains authoritative until the corresponding form inputs change. */
export function reconcileUgdReport(snapshot: string, generated: string, form: Record<string, unknown>, rows: unknown[], cpsr: boolean) {
  if (!snapshot) return stampUgdReport(generated, form, rows);
  const signatures = reportInputSignatures(form, rows);
  const changed = (key: keyof typeof signatures) => snapshot.match(new RegExp(`<meta\\b[^>]*name="ugd-${key}-signature"[^>]*content="([^"]+)"`, "i"))?.[1] !== signatures[key];
  return stampUgdReport(refreshUgdReportHtml(snapshot, generated, cpsr, { formula: changed("formula"), durations: changed("durations") }), form, rows);
}
