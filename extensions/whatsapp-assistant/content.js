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
    .launch,.primary{background:#174b43;color:white;border-color:#174b43}.launch:hover,.primary:hover{background:#226356}.launch{box-shadow:0 8px 25px #0003}
    .panel{position:absolute;right:0;bottom:54px;width:390px;max-width:calc(100vw - 32px);height:min(820px,85vh);background:#fff;border:1px solid #d9e2e6;border-radius:16px;box-shadow:0 18px 60px #102a4338;overflow:auto;overscroll-behavior:contain}
    [hidden]{display:none!important}.head{padding:18px;background:#f2f6f5;display:flex;justify-content:space-between;align-items:start;border-bottom:1px solid #dce6e3}.head strong{font-size:18px}.head small{display:block;color:#5d6d74}.body{padding:16px}.eyebrow{font-size:11px;letter-spacing:1.3px;color:#417466;font-weight:bold}
    h2{font-size:15px;margin:20px 0 8px}.notice{padding:10px;border-radius:8px;background:#edf4f8;margin:10px 0;white-space:pre-wrap;overflow-wrap:anywhere}.error{background:#fff0ee;color:#a52f25}.muted{color:#647580;font-size:12px}label{display:block;margin:10px 0 5px}input:not([type=checkbox]),textarea,select{width:100%;border:1px solid #cbd6dc;border-radius:8px;padding:9px;color:#203044;background:white}textarea{resize:vertical;min-height:80px}
    .row{display:flex;gap:7px;flex-wrap:wrap;align-items:center}.list{max-height:220px;overflow:auto;border:1px solid #e2e7eb;border-radius:9px;margin-top:10px}.message{display:flex;gap:9px;padding:10px;border-bottom:1px solid #edf0f2;margin:0}.message:last-child{border:0}.message input{margin-top:5px;flex-shrink:0}.message span{min-width:0;overflow-wrap:anywhere}.message small{display:block;color:#648078}.message p{margin:2px 0;white-space:pre-wrap;font-size:12px}.consent{display:flex;align-items:start;gap:8px;font-size:12px}.consent input{margin-top:4px}a{color:#185e52}.divider{border-top:1px solid #e0e7e9;margin-top:22px;padding-top:4px}
  </style><div class="shell"><button class="launch" id="toggle" aria-expanded="false">Unique Asistan</button>
  <section class="panel" id="panel" hidden aria-label="WhatsApp yanıt asistanı">
    <div class="head"><div><span class="eyebrow">UNIQUE ANALYSE · v0.2.0</span><br><strong>Yanıt sizin kontrolünüzde</strong><small id="contact">Bir sohbet açın</small></div><button id="close" aria-label="Asistanı kapat">×</button></div>
    <div class="body"><button id="connect">Portal bağlantısını kontrol et</button><p class="muted">Yalnız açık sohbette yüklenmiş metinler okunur. Yeni mesajlar sunucuya otomatik gönderilmez.</p>
    <div id="notice" class="notice" role="status" aria-live="polite">Mesaj seçin veya yerel karşılama şablonuyla başlayın.</div><a id="record" target="_blank" rel="noopener noreferrer" hidden>Kaydedilen talebi aç →</a>
    <h2>1. Yazışmaları seçin <small id="count">(0)</small></h2><div class="row"><button id="latest">Son geleni seç</button><button id="last">Son mesajı seç</button><button id="clear">Seçimi temizle</button><button id="rescan">Yeniden tara</button></div><div id="messages" class="list"></div>
    <h2>2. Yanıtı hazırlayın</h2><button id="welcome">Karşılama şablonu</button>
    <label for="mode">Öneri türü</label><select id="mode"><option value="reply">Mesaja göre kurumsal yanıt</option><option value="rewrite">Kendi taslağımı kurumsal dile çevir</option><option value="welcome">Mesaja özel karşılama</option></select>
    <label for="intent">Nasıl cevap vermek istiyorsunuz?</label><textarea id="intent" maxlength="2000" placeholder="Örn. Ürün sayısını ve istenen analizleri soralım."></textarea>
    <label class="consent"><input id="consent" type="checkbox"><span>Seçtiğim mesajların, kişi adının ve yazdığım taslağın Portal’daki CRM yapay zekâ sağlayıcısına öneri hazırlamak için iletilmesini onaylıyorum.</span></label>
    <button id="suggest" class="primary">Yanıt önerisi hazırla</button>
    <label for="draft">Düzenlenebilir yanıt</label><textarea id="draft" maxlength="4000" placeholder="Öneri burada görünecek. Göndermeden önce düzenleyebilirsiniz."></textarea><div class="row"><button id="copy">Kopyala</button><button id="insert" class="primary">WhatsApp yazma alanına aktar</button></div><p class="muted">Aktarma mesaj göndermez. Son kontrolün ardından WhatsApp’ın Gönder düğmesini kullanın.</p>
    <div class="divider"><h2>3. Seçilenleri Unique Talep’e kaydet</h2>
    <label for="company">Firma / müşteri adı</label><input id="company" maxlength="300">
    <label for="name">Yetkili</label><input id="name" maxlength="200">
    <label for="phone">Telefon (isteğe bağlı)</label><input id="phone" maxlength="50" type="tel">
    <small id="phone-hint" class="muted">Sohbetin telefon numarası otomatik okunur.</small><br><button id="phone-read">Telefonu kişi bilgisinden al</button>
    <label for="email">E-posta (isteğe bağlı)</label><input id="email" maxlength="320" type="email">
    <label for="subject">Talep konusu</label><input id="subject" maxlength="500">
    <label for="category">Talep türü</label><select id="category"><option>Fiyat Teklifi</option><option>Analiz Talebi</option><option>Bilgi Talebi</option><option>Diğer</option></select>
    <p class="muted">Yalnız işaretli yazışmalar ve yukarıdaki bilgiler Portal’a kaydedilir. Düzenlenebilir yanıt henüz gönderilmiş sayılmaz.</p>
    <button id="save" class="primary">Seçilen yazışmaları Unique Talep’e kaydet</button></div>
    </div></section></div>`;
  document.documentElement.appendChild(host);
  const $ = id => shadow.getElementById(id);
  let chat = null, messages = [], selected = new Set(), signature = "", busy = false, revision = 0;
  let epoch = 0, phoneAttempt = -1, phoneEdited = false, phoneLoading = false;
  function notify(text, error = false) { $("notice").textContent = text; $("notice").classList.toggle("error", error); }
  function readChat() {
    return dom.readChat(document);
  }
  function readMessages(current) {
    return dom.readMessages(current);
  }
  function resetDraft() { revision++; $("draft").value = ""; $("consent").checked = false; $("record").hidden = true; }
  function renderMessages() {
    $("messages").replaceChildren();
    if (!messages.length) { $("messages").textContent = "Metin mesajı bulunamadı. Bir sohbet açın veya mesajların yüklenmesini bekleyin."; }
    for (const message of messages) {
      const label = document.createElement("label"); label.className = "message";
      const input = document.createElement("input"); input.type = "checkbox"; input.checked = selected.has(message.id); input.disabled = busy;
      const span = document.createElement("span"), small = document.createElement("small"), text = document.createElement("p");
      small.textContent = `${message.direction === "incoming" ? "Müşteri" : "Biz"} ${message.timestamp}`;
      text.textContent = message.text; span.append(small, text); label.append(input, span);
      input.addEventListener("change", () => { if (input.checked) selected.add(message.id); else selected.delete(message.id); resetDraft(); $("count").textContent = `(${selected.size})`; });
      $("messages").append(label);
    }
    $("count").textContent = `(${selected.size})`;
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
  async function request(action, payload) {
    const result = await chrome.runtime.sendMessage({ type: "UNIQUE_WA_REQUEST", action, payload });
    if (!result || result.error) throw new Error(result?.error || "Eklenti bağlantısı kesildi. Sayfayı yenileyin.");
    return result;
  }
  async function run(task) {
    if (busy) return;
    busy = true;
    for (const el of shadow.querySelectorAll("button,input,textarea,select")) if (!["toggle", "close"].includes(el.id)) el.disabled = true;
    try { await task(); } catch (error) { notify(error.message || "İşlem tamamlanamadı.", true); }
    finally { busy = false; for (const el of shadow.querySelectorAll("button,input,textarea,select")) el.disabled = false; }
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
        // Do not open over search/media/group details or consume a stale contact drawer.
        const name = existing.querySelector('[data-testid="business-top-card-name-title"]')?.textContent?.trim();
        if (!dom.contactDrawer(document) || !name || name !== original.name) return;
      } else {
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
          const number = dom.drawerPhone(document);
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
  function toggle(open) { $("panel").hidden = !open; $("toggle").setAttribute("aria-expanded", String(open)); if (open) refresh(); }
  $("toggle").onclick = () => toggle($("panel").hidden); $("close").onclick = () => toggle(false);
  $("connect").onclick = () => run(async () => { const res = await request("status"); notify(`${res.user} · Unique Talep bağlantısı hazır.`); });
  $("latest").onclick = () => { refresh(); const last = messages.filter(m => m.direction === "incoming").at(-1); if (!last) return notify(messages.length ? "Bu sohbette yalnızca giden mesajlar var. Son mesajı seç düğmesini kullanabilir veya listedeki kutuları işaretleyebilirsiniz." : "Gelen metin mesajı bulunamadı.", !messages.length); selected = new Set([last.id]); resetDraft(); renderMessages(); };
  $("last").onclick = () => { refresh(); const last = messages.at(-1); if (!last) return notify("Seçilebilecek metin mesajı bulunamadı.", true); selected = new Set([last.id]); resetDraft(); renderMessages(); notify(last.direction === "incoming" ? "Son gelen mesaj seçildi." : "Son giden mesaj seçildi. Talebe kaydetmeden önce seçiminizi kontrol edin."); };
  $("clear").onclick = () => { selected.clear(); resetDraft(); renderMessages(); };
  $("rescan").onclick = () => { refresh(); notify(chat ? `${messages.length} metin mesajı bulundu. Mesajları işaretleyebilirsiniz.` : "Önce bir sohbet açın.", !chat); };
  $("phone").addEventListener("input", () => { phoneEdited = true; $("phone-hint").textContent = "Telefonu elle düzenlediniz; otomatik okuma üzerine yazmaz."; });
  $("phone-read").onclick = () => { refresh(); if (!chat) return notify("Önce bir sohbet açın.", true); if (phoneEdited && $("phone").value.trim()) return notify("Elle yazdığınız numara korundu. Yeniden okumak için telefon alanını boşaltın."); phoneEdited = false; void readPhone(true); };
  $("welcome").onclick = () => { refresh(); if (!chat) return notify("Önce bir sohbet açın.", true); $("draft").value = core.welcome; notify("Yerel karşılama şablonu hazır. Düzenleyebilirsiniz."); };
  for (const id of ["intent", "mode"]) $(id).addEventListener("input", resetDraft);
  $("suggest").onclick = () => run(async () => {
    const ctx = context();
    if (!$("consent").checked) throw new Error("Yapay zekâya iletim onayını işaretleyin.");
    if ($("mode").value === "rewrite" && !$("intent").value.trim()) throw new Error("Kurumsal dile çevrilecek yanıtınızı yazın.");
    const started = revision;
    notify("Seçilen mesajlardan yanıt önerisi hazırlanıyor…");
    const res = await request("suggest", { action: "suggest", ...ctx, mode: $("mode").value, intent: $("intent").value.trim(), aiConsent: true });
    refresh();
    if (started !== revision || !chat || chat.key !== ctx.chatKey) throw new Error("Sohbet veya seçili mesaj değişti. Önceki öneri kullanılmadı; yeniden hazırlayın.");
    $("draft").value = res.reply; notify("Öneri hazır. Metni kontrol edip düzenleyin.");
  });
  $("copy").onclick = () => run(async () => {
    const value = $("draft").value.trim(); if (!value) throw new Error("Önce bir yanıt hazırlayın.");
    await navigator.clipboard.writeText(value); notify("Yanıt kopyalandı. WhatsApp’a yapıştırıp kontrol edebilirsiniz.");
  });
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
    if (!document.execCommand("insertText", false, draft) || !composer.innerText.trim()) throw new Error("Aktarım doğrulanamadı. Kopyala düğmesiyle metni yapıştırın.");
    notify("Yanıt WhatsApp yazma alanına aktarıldı. Son kontrolü yapıp WhatsApp’ın Gönder düğmesini kullanın.");
  });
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
  });
  let timer;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(refresh, 250); }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-id", "title"] });
  refresh();
})();
