/* global chrome */
const PORTAL = "https://lab.uniqueanalyse.com";
const BRIDGE = `${PORTAL}/iletisim/whatsapp-asistan`;
let opening;
async function portalTab() {
  const tabs = await chrome.tabs.query({ url: `${BRIDGE}*` });
  if (tabs[0]) return tabs[0];
  if (!opening) opening = chrome.tabs.create({ url: BRIDGE, active: true }).finally(() => { opening = undefined; });
  return await opening;
}
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function bridgeReady(tab) {
  const ping = async () => { try { return (await chrome.tabs.sendMessage(tab.id, { type: "UNIQUE_PORTAL_PING" }, { frameId: 0 }))?.ready === true; } catch { return false; } };
  if (await ping()) return;
  // Updating an unpacked extension invalidates content scripts in already-open
  // Portal tabs. Reattach before sending the actual action, never replay a write.
  if (tab.status !== "loading") await chrome.tabs.reload(tab.id);
  for (let attempt = 0; attempt < 32; attempt++) {
    await pause(250);
    if (await ping()) return;
    const current = await chrome.tabs.get(tab.id);
    if (current.url && new URL(current.url).pathname === "/login") throw new Error("Portal oturumunuz kapalı. Açılan Portal sekmesinde giriş yapıp yeniden deneyin.");
  }
  throw new Error("Portal bağlantısı hazır değil. Portal sekmesindeki oturumu kontrol edip yeniden deneyin.");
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
    await bridgeReady(tab);
    try { return await chrome.tabs.sendMessage(tab.id, { type: "UNIQUE_PORTAL_REQUEST", action: message.action, payload: message.payload }, { frameId: 0 }); }
    catch { throw new Error("Portal işleminin sonucu alınamadı. Yanıt oluşturmayı tekrar deneyebilirsiniz; kayıt işlemi yaptıysanız önce Unique Talep listesini kontrol edin."); }
  })().then(respond, error => respond({ error: error.message || "Portal bağlantısı kurulamadı." }));
  return true;
});
