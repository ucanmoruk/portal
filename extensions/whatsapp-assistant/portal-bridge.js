/* global chrome */
(() => {
  if (location.pathname !== "/iletisim/whatsapp-asistan") return;
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    // Only our service worker, never web-page postMessage or another content script.
    if (sender.id !== chrome.runtime.id || sender.tab) return false;
    if (message?.type === "UNIQUE_PORTAL_PING") { respond({ ready: true }); return false; }
    if (message?.type !== "UNIQUE_PORTAL_REQUEST" || !["status", "suggest", "capture"].includes(message.action)) return false;
    (async () => {
      if (message.action !== "status" && (message.payload?.action !== message.action || JSON.stringify(message.payload).length > 80000)) throw new Error("Geçersiz işlem.");
      const response = await fetch("/api/whatsapp-assistant", {
        method: message.action === "status" ? "GET" : "POST", credentials: "same-origin", cache: "no-store",
        signal: AbortSignal.timeout(110000),
        ...(message.action === "status" ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(message.payload) }),
      });
      const data = await response.json().catch(() => ({ error: "Portal yanıtı okunamadı. Oturumunuzu kontrol edin." }));
      return response.ok ? data : { error: data.error || `Portal hatası (${response.status}).` };
    })().then(respond, () => respond({ error: "Portal’a ulaşılamadı veya işlem zaman aşımına uğradı. Kaydı Unique Talep’ten kontrol ederek tekrar deneyin." }));
    return true;
  });
})();
