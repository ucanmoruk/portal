/* global chrome, PortalWhatsAppCore, PortalWhatsAppDOM */
(() => {
  if (document.getElementById("unique-whatsapp-assistant")) return;
  const core = PortalWhatsAppCore;
  const dom = PortalWhatsAppDOM;
  const host = document.createElement("div"); host.id = "unique-whatsapp-assistant";
  host.style.cssText = "position:fixed;right:22px;bottom:22px;z-index:2147483000";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>
    :host{all:initial;color-scheme:light}*{box-sizing:border-box}button,input,textarea,select{font:inherit}
    .shell{font:14px/1.5 Arial,sans-serif;color:#203044}button{cursor:pointer;border:1px solid #ccd5dd;border-radius:9px;padding:9px 12px;background:#fff;color:#203044}button:hover{background:#edf3f6}button:disabled{opacity:.5;cursor:wait}
    .launch,.primary{background:#174b43;color:white;border-color:#174b43}.launch:hover,.primary:hover{background:#226356}.launch{box-shadow:0 8px 25px #0003}.docked .launch{display:none}.docked .panel{position:fixed;top:0;right:0;bottom:0;width:var(--dock);max-width:none;height:100vh;border-radius:0;border-width:0 0 0 1px;box-shadow:-6px 0 24px #102a4318}.head .tools{display:flex;gap:6px}.head .tools button{padding:6px 10px}
    .panel{position:absolute;right:0;bottom:54px;width:390px;max-width:calc(100vw - 32px);height:min(820px,85vh);background:#fff;border:1px solid #d9e2e6;border-radius:16px;box-shadow:0 18px 60px #102a4338;overflow:auto;overscroll-behavior:contain}
    [hidden]{display:none!important}.head{padding:18px;background:#f2f6f5;display:flex;justify-content:space-between;align-items:start;border-bottom:1px solid #dce6e3}.head strong{font-size:18px}.head small{display:block;color:#5d6d74}.body{padding:16px}.eyebrow{font-size:11px;letter-spacing:1.3px;color:#417466;font-weight:bold}
    h2{font-size:15px;margin:20px 0 8px}.notice{padding:10px;border-radius:8px;background:#edf4f8;margin:10px 0;white-space:pre-wrap;overflow-wrap:anywhere}.error{background:#fff0ee;color:#a52f25}.status{padding:8px 10px;border-radius:8px;background:#edf4f8;margin:8px 0;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}.muted{color:#647580;font-size:12px}label{display:block;margin:10px 0 5px}input:not([type=checkbox]),textarea,select{width:100%;border:1px solid #cbd6dc;border-radius:8px;padding:9px;color:#203044;background:white}textarea{resize:vertical;min-height:80px}
    .row{display:flex;gap:7px;flex-wrap:wrap;align-items:center}.list{position:relative;max-height:220px;overflow:auto;border:1px solid #e2e7eb;border-radius:9px;margin-top:10px}.message{display:flex;gap:9px;padding:10px;border-bottom:1px solid #edf0f2;margin:0}.message:last-child{border:0}.message.picked{background:#e8f4ef;box-shadow:inset 3px 0 #174b43}.message input{margin-top:5px;flex-shrink:0}.message span{min-width:0;overflow-wrap:anywhere}.message small{display:block;color:#648078}.message p{margin:2px 0;white-space:pre-wrap;font-size:12px}a{color:#185e52}.divider{border-top:1px solid #e0e7e9;margin-top:22px;padding-top:4px}
  </style><div class="shell"><button class="launch" id="toggle" aria-expanded="false">Unique Asistan</button>
  <section class="panel" id="panel" hidden aria-label="WhatsApp yanıt asistanı">
    <div class="head"><div><span class="eyebrow">UNIQUE ANALYSE · v0.2.4</span><br><strong>Yanıt sizin kontrolünüzde</strong><small id="contact">Bir sohbet açın</small></div><div class="tools"><button id="dock" title="Yana sabitle / sohbetin üzerinde aç">⇆</button><button id="close" aria-label="Asistanı kapat">×</button></div></div>
    <div class="body"><button id="connect">Portal bağlantısını kontrol et</button><p class="muted">Yalnız açık sohbette yüklenmiş metinler okunur. Yeni mesajlar sunucuya otomatik gönderilmez.</p>
    <div id="notice" class="notice" role="status" aria-live="polite">Mesaj seçin veya yerel karşılama şablonuyla başlayın.</div><a id="record" target="_blank" rel="noopener noreferrer" hidden>Kaydedilen talebi aç →</a>
    <h2>1. Yazışmaları seçin <small id="count">(0)</small></h2><div class="row"><button id="latest">Son geleni seç</button><button id="last">Son mesajı seç</button><button id="clear">Seçimi temizle</button><button id="rescan">Yeniden tara</button></div><div id="messages" class="list"></div>
    <h2>2. Yanıtı hazırlayın</h2><button id="welcome">Karşılama şablonu</button>
    <label for="mode">Öneri türü</label><select id="mode"><option value="reply">Mesaja göre kurumsal yanıt</option><option value="rewrite">Kendi taslağımı kurumsal dile çevir</option><option value="welcome">Mesaja özel karşılama</option></select>
    <label for="intent">Nasıl cevap vermek istiyorsunuz?</label><textarea id="intent" maxlength="2000" placeholder="İsteğe bağlı. Örn. Fiyatı teklifle ileteceğimizi söyleyelim, ürün sayısını soralım."></textarea>
    
    <button id="suggest" class="primary">Yanıt önerisi hazırla</button><p id="suggest-status" class="status" role="status" aria-live="polite" hidden></p><p class="muted">Mesaj seçmezseniz son giden mesajımızdan sonra gelen, cevap bekleyen mesajlar yanıtlanır.</p>
    <label for="draft">Düzenlenebilir yanıt</label><textarea id="draft" maxlength="4000" placeholder="Öneri burada görünecek. Göndermeden önce düzenleyebilirsiniz."></textarea><div class="row"><button id="copy">Kopyala</button><button id="insert" class="primary">WhatsApp yazma alanına aktar</button></div><p id="draft-status" class="status" role="status" aria-live="polite" hidden></p><p class="muted">Aktarma mesaj göndermez. Son kontrolün ardından WhatsApp’ın Gönder düğmesini kullanın.</p>
    <div class="divider"><h2>3. Seçilenleri Unique Talep’e kaydet</h2>
    <label for="company">Firma / müşteri adı</label><input id="company" maxlength="300">
    <label for="name">Yetkili</label><input id="name" maxlength="200">
    <label for="phone">Telefon (isteğe bağlı)</label><input id="phone" maxlength="50" type="tel">
    <small id="phone-hint" class="muted">Sohbetin telefon numarası otomatik okunur.</small><br><button id="phone-read">Telefonu kişi bilgisinden al</button>
    <label for="email">E-posta (isteğe bağlı)</label><input id="email" maxlength="320" type="email">
    <label for="subject">Talep konusu</label><input id="subject" maxlength="500">
    <label for="category">Talep türü</label><select id="category"><option>Fiyat Teklifi</option><option>Analiz Talebi</option><option>Bilgi Talebi</option><option>Diğer</option></select>
    <p class="muted">Yalnız işaretli yazışmalar ve yukarıdaki bilgiler Portal’a kaydedilir. Düzenlenebilir yanıt henüz gönderilmiş sayılmaz.</p>
    <button id="save" class="primary">Seçilen yazışmaları Unique Talep’e kaydet</button><p id="save-status" class="status" role="status" aria-live="polite" hidden></p></div>
    </div></section></div>`;
  document.documentElement.appendChild(host);
  const $ = id => shadow.getElementById(id);
  let chat = null, messages = [], selected = new Set(), signature = "", busy = false, revision = 0;
  let epoch = 0, phoneAttempt = -1, phoneEdited = false, phoneLoading = false, local = null;
  // Results also appear beside the button that was pressed: the top notice is often scrolled out of view.
  function notify(text, error = false) {
    for (const el of [$("notice"), local && $(local)].filter(Boolean)) { el.textContent = text; el.classList.toggle("error", error); el.hidden = false; }
  }
  function readChat() {
    return dom.readChat(document);
  }
  function readMessages(current) {
    return dom.readMessages(current);
  }
  function resetDraft() { revision++; $("draft").value = ""; $("record").hidden = true; for (const id of ["suggest-status", "draft-status", "save-status"]) $(id).hidden = true; }
  function renderMessages() {
    $("messages").replaceChildren();
    if (!messages.length) { $("messages").textContent = "Metin mesajı bulunamadı. Bir sohbet açın veya mesajların yüklenmesini bekleyin."; }
    for (const message of messages) {
      const label = document.createElement("label"); label.className = selected.has(message.id) ? "message picked" : "message";
      const input = document.createElement("input"); input.type = "checkbox"; input.checked = selected.has(message.id); input.disabled = busy;
      const span = document.createElement("span"), small = document.createElement("small"), text = document.createElement("p");
      small.textContent = `${message.direction === "incoming" ? "Müşteri" : "Biz"} ${message.timestamp}`;
      text.textContent = message.text; span.append(small, text); label.append(input, span);
      input.addEventListener("change", () => { if (input.checked) selected.add(message.id); else selected.delete(message.id); label.classList.toggle("picked", input.checked); resetDraft(); $("count").textContent = `(${selected.size})`; });
      $("messages").append(label);
    }
    $("count").textContent = `(${selected.size})`;
  }
  // After an automatic selection, bring the chosen message into view inside the list.
  function revealSelected() {
    const list = $("messages"), picked = [...list.querySelectorAll(".message.picked")].at(-1);
    if (!picked) return;
    list.scrollTop = Math.max(0, picked.offsetTop - (list.clientHeight - picked.offsetHeight) / 2);
    picked.scrollIntoView?.({ block: "nearest" });
  }
  function refresh() {
    const current = readChat();
    if ((!dom.sameChat(chat, current) && (chat || current)) || chat?.main !== current?.main) {
      chat = current; selected.clear(); messages = []; signature = ""; resetDraft();
      epoch++; phoneEdited = false; phoneAttempt = -1;
      for (const id of ["intent", "company", "name", "phone", "email", "subject"]) $(id).value = "";
      $("contact").textContent = chat ? chat.name : "Kimliği doğrulanabilen bir sohbet açın";
      if (chat) { $("company").value = chat.name; $("name").value = chat.name; $("phone").value = chat.phone; $("subject").value = `WhatsApp · ${chat.name}`; }
      $("phone-hint").textContent = chat?.phone ? "Telefon sohbet bilgisinden alındı. Düzenleyebilirsiniz." : "Telefon kişi bilgisinden okunacak.";
      notify(chat ? "Sohbet açıldı. İşlemek istediğiniz mesajları seçin." : "Açık bir metin sohbeti bulunamadı. Bir sohbet açıp Yeniden tara’ya basın.");
    }
    else chat = current;
    const next = chat ? readMessages(chat) : [], nextSignature = JSON.stringify(next);
    if (signature !== nextSignature) {
      const previousSelection = JSON.stringify(messages.filter(m => selected.has(m.id)));
      const newIncoming = next.some(m => m.direction === "incoming" && !messages.some(old => old.id === m.id));
      messages = next; signature = nextSignature;
      selected = new Set([...selected].filter(id => messages.some(m => m.id === id)));
      if (previousSelection !== JSON.stringify(messages.filter(m => selected.has(m.id)))) resetDraft();
      renderMessages();
      if (newIncoming && !busy) notify("Yeni gelen mesajlar var. İlgili mesajı seçip karşılama veya yanıt hazırlayabilirsiniz.");
    }
    if (chat && !$("panel").hidden && !$("phone").value && !phoneEdited && phoneAttempt !== epoch && !phoneLoading) void readPhone();
  }
  function context() {
    refresh();
    if (!dom.sameChat(chat, readChat())) throw new Error("Sohbet değişti. Mesajları yeniden seçin.");
    if (!chat) throw new Error("Önce bir WhatsApp sohbeti açın.");
    return { chatKey: chat.key, contact: chat.name, messages: core.checkedMessages(messages, selected) };
  }
  // Reloading/updating the extension orphans this script in already-open tabs:
  // chrome.runtime disappears. Ask for a page refresh instead of a raw TypeError.
  const STALE = "Eklenti güncellendi veya yeniden yüklendi. WhatsApp sayfasını yenileyin (⌘R / F5), sonra tekrar deneyin.";
  async function request(action, payload) {
    if (!globalThis.chrome?.runtime?.id) throw new Error(STALE);
    let result;
    try { result = await chrome.runtime.sendMessage({ type: "UNIQUE_WA_REQUEST", action, payload }); }
    catch (error) { throw new Error(/context invalidated|receiving end|undefined/i.test(error?.message || "") ? STALE : (error?.message || STALE)); }
    if (!result || result.error) throw new Error(result?.error || "Eklenti bağlantısı kesildi. Sayfayı yenileyin.");
    return result;
  }
  async function run(task, status = null) {
    if (busy) return;
    busy = true; local = status;
    for (const el of shadow.querySelectorAll("button,input,textarea,select")) if (!["toggle", "close", "dock"].includes(el.id)) el.disabled = true;
    try { await task(); } catch (error) { notify(error.message || "İşlem tamamlanamadı.", true); }
    finally { busy = false; local = null; for (const el of shadow.querySelectorAll("button,input,textarea,select")) el.disabled = false; }
  }
  async function readPhone(force = false) {
    if (phoneLoading || !chat || (!force && phoneEdited)) return;
    const original = chat, started = epoch;
    phoneLoading = true; phoneAttempt = started;
    let opened = false, touched = false, drawer;
    const touch = event => { if (event.isTrusted && event.target.closest?.('[data-testid="drawer-right"]')) touched = true; };
    document.addEventListener("pointerdown", touch, true);
    try {
      if (original.isGroup) { $("phone-hint").textContent = "Grup sohbetinden kişi telefonu alınmaz. İlgili kişinin numarasını elle girebilirsiniz."; return; }
      if (!force && $("phone").value) return;
      $("phone-hint").textContent = "Kişi bilgisinden telefon okunuyor…";
      const candidate = document.querySelector('[data-testid="drawer-right"]');
      const existing = candidate && candidate.getBoundingClientRect().width > 0 ? candidate : null;
      if (existing) {
        // Never read a different contact's card. An explicit retry may replace
        // an unrelated search/media/old contact drawer with this chat's card.
        if (!dom.drawerMatchesContact(document, original)) {
          if (!force) return;
          const close = existing.querySelector('button[aria-label="Kapat"],button[aria-label="Close"]');
          if (!close) return;
          close.click();
        }
      }
      if (!existing || !dom.drawerMatchesContact(document, original)) {
        const button = original.main.querySelector('[data-testid="conversation-info-header-button"]');
        if (!button) return;
        opened = true; button.click();
      }
      const value = await new Promise(resolve => {
        let observer, timer;
        const finish = value => { observer?.disconnect(); clearTimeout(timer); resolve(value); };
        const scan = () => {
          if (epoch !== started || !dom.sameChat(original, readChat())) return finish("");
          drawer = document.querySelector('[data-testid="drawer-right"]');
          const number = (opened || dom.drawerMatchesContact(document, original)) ? dom.drawerPhone(document) : "";
          if (number) finish(number);
        };
        observer = new MutationObserver(scan); observer.observe(document.body, { childList: true, subtree: true, characterData: true });
        timer = setTimeout(() => finish(""), 5000); scan();
      });
      if (started === epoch && dom.sameChat(original, readChat()) && !phoneEdited && value) {
        $("phone").value = value;
        $("phone-hint").textContent = "Telefon kişi bilgisinden alındı. Düzenleyebilirsiniz.";
      }
    } catch {
      if (started === epoch) $("phone-hint").textContent = "Telefon bilgisi okunamadı. Elle girebilirsiniz.";
    } finally {
      document.removeEventListener("pointerdown", touch, true);
      if (opened && !touched && started === epoch && dom.sameChat(original, readChat()) && drawer?.isConnected) {
        drawer.querySelector('button[aria-label="Kapat"],button[aria-label="Close"]')?.click();
      }
      if (started === epoch && !$("phone").value && !original.isGroup) $("phone-hint").textContent = "Numara okunamadı; açık kişi bilgisi panelini kapatıp tekrar deneyebilir veya elle girebilirsiniz.";
      phoneLoading = false;
      if (started !== epoch) queueMicrotask(refresh);
    }
  }
  // Docked: WhatsApp is narrowed so the panel sits beside the chat instead of covering it.
  // The host lives on <html>, outside <body>, so narrowing body never moves the panel itself.
  const DOCK = 400; let dockPreferred = true;
  const pageStyle = document.createElement("style"); pageStyle.id = "unique-whatsapp-assistant-dock";
  pageStyle.textContent = `body{width:calc(100% - ${DOCK}px)!important;min-width:0!important;transform:translateZ(0)!important;overflow:hidden!important}`;
  function layout() {
    const docked = !$("panel").hidden && dockPreferred && window.innerWidth >= 1000;
    shadow.querySelector(".shell").classList.toggle("docked", docked);
    shadow.querySelector(".shell").style.setProperty("--dock", `${DOCK}px`);
    if (docked && !pageStyle.isConnected) document.head.append(pageStyle);
    if (!docked) pageStyle.remove();
    $("dock").textContent = dockPreferred ? "⇆ Yüzer" : "⇆ Yana sabitle";
    window.dispatchEvent(new Event("resize"));
  }
  function toggle(open) { $("panel").hidden = !open; $("toggle").setAttribute("aria-expanded", String(open)); layout(); if (open) refresh(); }
  $("dock").onclick = () => { dockPreferred = !dockPreferred; layout(); };
  let lastWidth = window.innerWidth;
  window.addEventListener("resize", () => { if (window.innerWidth !== lastWidth) { lastWidth = window.innerWidth; layout(); } });
  $("toggle").onclick = () => toggle($("panel").hidden); $("close").onclick = () => toggle(false);
  $("connect").onclick = () => run(async () => { const res = await request("status"); notify(`${res.user} · Unique Talep bağlantısı hazır.`); });
  $("latest").onclick = () => { refresh(); const last = messages.filter(m => m.direction === "incoming").at(-1); if (!last) return notify(messages.length ? "Bu sohbette yalnızca giden mesajlar var. Son mesajı seç düğmesini kullanabilir veya listedeki kutuları işaretleyebilirsiniz." : "Gelen metin mesajı bulunamadı.", !messages.length); selected = new Set([last.id]); resetDraft(); renderMessages(); revealSelected(); };
  $("last").onclick = () => { refresh(); const last = messages.at(-1); if (!last) return notify("Seçilebilecek metin mesajı bulunamadı.", true); selected = new Set([last.id]); resetDraft(); renderMessages(); revealSelected(); notify(last.direction === "incoming" ? "Son gelen mesaj seçildi." : "Son giden mesaj seçildi. Talebe kaydetmeden önce seçiminizi kontrol edin."); };
  $("clear").onclick = () => { selected.clear(); resetDraft(); renderMessages(); };
  $("rescan").onclick = () => { refresh(); notify(chat ? `${messages.length} metin mesajı bulundu. Mesajları işaretleyebilirsiniz.` : "Önce bir sohbet açın.", !chat); };
  $("phone").addEventListener("input", () => { phoneEdited = true; $("phone-hint").textContent = "Telefonu elle düzenlediniz; otomatik okuma üzerine yazmaz."; });
  $("phone-read").onclick = () => { refresh(); if (!chat) return notify("Önce bir sohbet açın.", true); if (phoneEdited && $("phone").value.trim()) return notify("Elle yazdığınız numara korundu. Yeniden okumak için telefon alanını boşaltın."); phoneEdited = false; void readPhone(true); };
  $("welcome").onclick = () => { refresh(); if (!chat) return notify("Önce bir sohbet açın.", true); $("draft").value = core.welcome; notify("Yerel karşılama şablonu hazır. Düzenleyebilirsiniz."); };
  for (const id of ["intent", "mode"]) $(id).addEventListener("input", () => { revision++; });
  $("suggest").onclick = () => run(async () => {
    refresh();
    if (!selected.size && chat && $("mode").value !== "rewrite") {
      // Nothing waiting after our last message: answer the latest customer message instead.
      const pending = core.unanswered(messages);
      if (!pending.length) pending.push(...messages.filter(m => m.direction === "incoming").slice(-1).map(m => m.id));
      if (!pending.length) throw new Error("Bu sohbette yanıtlanacak gelen mesaj bulunamadı. Yanıtlanacak mesajı listeden işaretleyin.");
      selected = new Set(pending); renderMessages(); revealSelected();
    }
    const ctx = { ...context(), history: core.historyFor(messages, selected) };
    if ($("mode").value === "rewrite" && !$("intent").value.trim()) throw new Error("Kurumsal dile çevrilecek yanıtınızı yazın.");
    const started = revision;
    notify("Seçilen mesajlardan yanıt önerisi hazırlanıyor…");
    const res = await request("suggest", { action: "suggest", ...ctx, mode: $("mode").value, intent: $("intent").value.trim(), aiConsent: true });
    refresh();
    if (started !== revision || !chat || chat.key !== ctx.chatKey) throw new Error("Sohbet veya seçili mesaj değişti. Önceki öneri kullanılmadı; yeniden hazırlayın.");
    $("draft").value = res.reply;
    notify(res.missingInfo?.length ? `Öneri hazır. Müşteriden henüz alınmamış bilgiler: ${res.missingInfo.join(", ")}.` : "Öneri hazır. Metni kontrol edip düzenleyin.");
  }, "suggest-status");
  $("copy").onclick = () => run(async () => {
    const value = $("draft").value.trim(); if (!value) throw new Error("Önce bir yanıt hazırlayın.");
    await navigator.clipboard.writeText(value); notify("Yanıt kopyalandı. WhatsApp’a yapıştırıp kontrol edebilirsiniz.");
  }, "draft-status");
  $("insert").onclick = () => run(async () => {
    const draft = $("draft").value.trim(), original = chat;
    refresh();
    if (!dom.sameChat(original, chat) || !chat || !draft || !$("draft").value.trim()) throw new Error("Sohbet değişti veya yanıt boş. Yanıtı yeniden hazırlayın.");
    const composer = chat.main.querySelector('footer [contenteditable="true"][role="textbox"]');
    if (!composer) throw new Error("WhatsApp yazma alanı bulunamadı. Kopyala düğmesini kullanın.");
    if (composer.innerText.trim()) throw new Error("WhatsApp yazma alanında metin var. Önce onu kontrol edin veya temizleyin; üzerine yazılmadı.");
    composer.focus();
    const selection = window.getSelection(), range = document.createRange(); range.selectNodeContents(composer); range.collapse(false); selection.removeAllRanges(); selection.addRange(range);
    // Native editor insertion preserves WhatsApp's own input handling. Never click Send or press Enter.
    // WhatsApp's editor applies the text asynchronously and may report false or
    // re-render the field, so verify by polling the (re-queried) composer instead.
    document.execCommand("insertText", false, draft);
    const typed = () => (chat.main.querySelector('footer [contenteditable="true"][role="textbox"]')?.innerText || "").trim();
    for (let i = 0; i < 20 && !typed(); i++) await new Promise(resolve => setTimeout(resolve, 50));
    if (!typed()) throw new Error("Aktarım doğrulanamadı. Kopyala düğmesiyle metni yapıştırın.");
    notify("Yanıt WhatsApp yazma alanına aktarıldı. Son kontrolü yapıp WhatsApp’ın Gönder düğmesini kullanın.");
  }, "draft-status");
  $("save").onclick = () => run(async () => {
    const ctx = context(), started = revision;
    if (phoneLoading) throw new Error("Telefon bilgisi okunuyor. Birkaç saniye sonra tekrar kaydedin.");
    const payload = { action: "capture", ...ctx, companyName: $("company").value.trim(), name: $("name").value.trim(), phone: $("phone").value.trim(), email: $("email").value.trim(), subject: $("subject").value.trim(), category: $("category").value };
    if (!payload.companyName || !payload.subject) throw new Error("Firma/müşteri adını ve talep konusunu doldurun.");
    if (payload.email && !$("email").checkValidity()) throw new Error("E-posta adresini kontrol edin.");
    notify("Seçilen yazışmalar Unique Talep’e kaydediliyor…");
    const res = await request("capture", payload);
    refresh();
    const changed = started !== revision || !chat || chat.key !== ctx.chatKey;
    notify(`${changed ? "Önceki sohbetin seçili mesajları: " : ""}${res.created ? "Talep oluşturuldu" : "Bu yazışmalar zaten kayıtlı"} · #${res.id}.`);
    if (/^\/iletisim\/unique-talep\/\d+$/.test(res.url)) { $("record").href = `https://lab.uniqueanalyse.com${res.url}`; $("record").hidden = false; }
  }, "save-status");
  let timer;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(refresh, 250); }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-id", "title"] });
  refresh();
})();
