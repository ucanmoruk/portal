/* global chrome */
const PORTAL = "https://lab.uniqueanalyse.com";
const BRIDGE = `${PORTAL}/iletisim/whatsapp-asistan`;
let opening;
async function portalTab() {
  const tabs = await chrome.tabs.query({ url: `${BRIDGE}*` });
  if (tabs[0]) return tabs[0];
  if (!opening) opening = chrome.tabs.create({ url: BRIDGE, active: true }).finally(() => { opening = undefined; });
  await opening;
  throw new Error("Portal bağlantı sekmesi açıldı. Gerekirse giriş yapın, sonra WhatsApp’ta işlemi tekrar deneyin.");
}
chrome.action.onClicked.addListener(() => {
  portalTab().then(tab => chrome.tabs.update(tab.id, { active: true })).catch(() => {});
});
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab
    || !sender.url?.startsWith("https://web.whatsapp.com/") || message?.type !== "UNIQUE_WA_REQUEST") return false;
  if (!["status", "suggest", "capture"].includes(message.action) || JSON.stringify(message).length > 80000
    || (message.action !== "status" && message.payload?.action !== message.action)) {
    respond({ error: "Geçersiz asistan işlemi." }); return false;
  }
  (async () => {
    const tab = await portalTab();
    try { return await chrome.tabs.sendMessage(tab.id, { type: "UNIQUE_PORTAL_REQUEST", action: message.action, payload: message.payload }, { frameId: 0 }); }
    catch { throw new Error("Portal bağlantı sayfasını yenileyip oturum açın, sonra tekrar deneyin."); }
  })().then(respond, error => respond({ error: error.message || "Portal bağlantısı kurulamadı." }));
  return true;
});
