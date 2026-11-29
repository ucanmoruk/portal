export const NUMUNE_KABUL_PORTAL_URL = "https://portal.uniqueanalyse.com";
export const NUMUNE_KABUL_MAIL_FROM_DEFAULT = "Unique Analyse <info@uniqueanalyse.com>";
export const NUMUNE_KABUL_SIGNATURE = { name: "Numune Kabul Ekibi", mobile: "+90 (540) 886 16 27", web: "www.uniqueanalyse.com", webUrl: "https://www.uniqueanalyse.com", address: "Atatürk Mahallesi Hadımköy Yolu Cad. No:10 / 7 Esenyurt, İstanbul" };

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const BLUE = "#4b3aff";

type BilgiMailOptions = { signatureName: string; intro: string; numuneAdlari: string[]; logoSrc: string };
function renderBilgiMail({ signatureName, intro, numuneAdlari, logoSrc }: BilgiMailOptions) {
  const s = { ...NUMUNE_KABUL_SIGNATURE, name: signatureName };
  const label = (t: string) => `<b style="color:${BLUE}">${t}</b>`;
  const portalLink = `<a href="${NUMUNE_KABUL_PORTAL_URL}" style="color:#0b57d0">${esc(NUMUNE_KABUL_PORTAL_URL.replace("https://", ""))}</a>`;
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"></head><body style="margin:0;padding:16px;background:#fff;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1d1d1f">
<p style="margin:0 0 14px">Sayın Yetkili,</p>
<p style="margin:0 0 14px">${esc(intro).replace("{portal}", portalLink)}</p>
<p style="margin:0 0 6px"><b>Numune isimleri:</b></p>
<ul style="margin:0 0 14px;padding-left:22px">${numuneAdlari.map(n => `<li>${esc(n)}</li>`).join("")}</ul>
<p style="margin:0 0 22px">İyi çalışmalar dileriz.</p>
<div style="color:${BLUE};margin-bottom:14px">Saygılarımla,</div>
<div style="font-weight:bold;color:#000;margin-bottom:14px">${esc(s.name)}</div>
<div>${label("Mobile:")} ${esc(s.mobile)}</div>
<div>${label("Web:")} <a href="${s.webUrl}" style="color:#0b57d0">${esc(s.web)}</a></div>
<div>${label("Adress:")} ${esc(s.address)}</div>
<div style="margin-top:18px"><img src="${esc(logoSrc)}" alt="Unique Analyse" width="300" style="display:block;width:300px;height:auto;border:0"></div>
</body></html>`;
  const text = `Sayın Yetkili,\n\n${intro.replace("{portal}", NUMUNE_KABUL_PORTAL_URL.replace("https://", ""))}\n\nNumune isimleri:\n${numuneAdlari.map(n => `- ${n}`).join("\n")}\n\nİyi çalışmalar dileriz.\n\nSaygılarımla,\n${s.name}\n\nMobile: ${s.mobile}\nWeb: ${s.web}\nAdress: ${s.address}`;
  return { html, text };
}

/** Numune kabul bilgi maili: sabit metin + numune isimleri + Unique Analyse imzası. */
export function buildNumuneBilgiMail(numuneAdlari: string[], logoSrc = "cid:unique-logo-wide") {
  return renderBilgiMail({ signatureName: "Numune Kabul Ekibi", numuneAdlari, logoSrc,
    intro: "Aşağıda isimleri belirtilen numuneler tarafımıza ulaşmış olup, test işlemleri başlamıştır. Ürünleriniz ile ilgili süreci müşteri portalımız (link : {portal}) üzerinden takip edebilirsiniz." });
}
/** Raporlar portala yüklendiğinde müşteriye giden bilgi maili. */
export function buildRaporPortalMail(numuneAdlari: string[], logoSrc = "cid:unique-logo-wide") {
  return renderBilgiMail({ signatureName: "Raporlama Ekibi", numuneAdlari, logoSrc,
    intro: "Aşağıda isimleri belirtilen numunelerinize ait test raporları müşteri portalımıza yüklenmiştir. Ürünleriniz ile ilgili raporları müşteri portalımız (link : {portal}) üzerinden takip edebilirsiniz." });
}
