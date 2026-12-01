import { sanitizeDocumentHtml, htmlToPlainText } from "@/lib/htmlSanitize";
import type { CrmCompany } from "@/lib/crmRules";

export const CRM_EMAIL_LIMIT = 750000;
export const escapeEmailHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
export const textToEmailHtml = (text: string) => `<p>${escapeEmailHtml(text).replace(/\n/g, "<br />")}</p>`;
export function sanitizeCrmEmailHtml(html: string) {
  return sanitizeDocumentHtml(html, { preserveHeadingCase: true });
}
export function normalizeCrmEmailSpacing(html: string) {
  const clean = sanitizeCrmEmailHtml(html);
  // Editor CSS is absent in mail clients (especially Outlook). Keep spacing inline
  // and let the paragraph margin provide the gap instead of empty editor blocks.
  return clean.replace(/<p\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi, "")
    .replace(/<p\b([^>]*)>/gi, (_tag, attrs: string) => {
      const style = attrs.match(/\sstyle="([^"]*)"/i)?.[1] || "";
      const preserved = style.split(";").filter(part => !/^\s*(?:margin(?:-(?:top|right|bottom|left))?|line-height)\s*:/i.test(part)).filter(Boolean).join(";");
      return `<p${attrs.replace(/\sstyle="[^"]*"/i, "")} style="${preserved}${preserved ? ";" : ""}margin:0 0 10px;line-height:1.5">`;
    });
}
export function emailHasContent(html: string) {
  return Boolean(htmlToPlainText(html).trim() || /<img\b[^>]*\bsrc=/i.test(html));
}
export function renderCrmEmail(body: string, format: "text" | "html" | undefined, company: CrmCompany) {
  const html = format === "html" ? sanitizeCrmEmailHtml(body) : textToEmailHtml(body);
  return normalizeCrmEmailSpacing(html.replace(/\{\{(firma|yetkili)\}\}/g, (_, key: string) => escapeEmailHtml(key === "firma" ? company.name : company.contact || "Yetkili")));
}
export function emailPreviewDocument(html: string) {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>body{margin:0;padding:20px;font:14px/1.6 Arial,sans-serif;color:#20242a;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%;border-collapse:collapse}td,th{padding:8px}pre{white-space:pre-wrap}a{color:#1769aa}</style></head><body>${normalizeCrmEmailSpacing(html)}</body></html>`;
}

/** Replace the former CRM sender signature while preserving the message itself. */
export function appendCrmSignature(html: string, signature: string) {
  const text = htmlToPlainText(html).toLocaleLowerCase("tr-TR");
  const busra = signature.includes("busra@uniqueanalyse.com");
  if (busra && text.includes("büşra albayrak") && text.includes("540")) return html;
  if (!busra && text.includes("managing director") && /oğuzhan|oguzhan/.test(text)) return html;
  if (busra && text.includes("managing director") && /oğuzhan|oguzhan/.test(text)) {
    const standard = html.lastIndexOf('<div style="font-family:Tahoma');
    const closing = html.search(/<(?:p|div)[^>]*>\s*Saygılarımla[,<]/i);
    const start = Math.max(standard, closing);
    if (start >= 0) html = html.slice(0, start);
  }
  return `${html}<div style="margin-top:20px">${signature}</div>`;
}
