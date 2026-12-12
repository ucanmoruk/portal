/* Read only the rendered conversation. No WhatsApp runtime/store/private API access. */
(function (root) {
  const text = node => (node?.innerText || node?.textContent || "").trim();
  function contactName(node) {
    if (!node) return "";
    const visit = n => n.nodeType === 3 ? n.textContent : n.tagName === "IMG" ? n.getAttribute("alt") || "" : [...n.childNodes].map(visit).join("");
    return visit(node).normalize("NFKC").trim().replace(/\s+/g, " ");
  }
  function phone(value) {
    const raw = String(value || "").trim().replace(/^tel:/i, "");
    if (!/^\+?[\d\s().-]+$/.test(raw)) return "";
    const digits = raw.replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15 ? `${raw.startsWith("+") ? "+" : ""}${digits}` : "";
  }
  function legacyChatId(id) { return /^(?:true|false)_(.+?)_/.exec(id || "")?.[1] || ""; }
  function jidPhone(jid) {
    const match = /^(\d{7,15})(?::\d+)?@(?:c\.us|s\.whatsapp\.net)$/.exec(jid || "");
    return match ? `+${match[1]}` : "";
  }
  function readChat(doc) {
    const main = doc.querySelector('#main,[data-testid="conversation-panel-wrapper"]');
    if (!main) return null;
    const title = main.querySelector('header [data-testid="conversation-info-header-chat-title"]')
      || main.querySelector('header [data-testid="conversation-info-header-chat-title-name"]')
      || main.querySelector('header span[title]');
    const name = (title?.getAttribute("title") || contactName(title)).trim();
    if (!name) return null;
    const ids = [...main.querySelectorAll('[data-id],[data-testid^="conv-msg-"]')]
      .map(el => el.getAttribute("data-id") || el.getAttribute("data-testid").slice(9)).filter(Boolean);
    const jid = ids.map(legacyChatId).find(Boolean) || "";
    const selection = doc.querySelector('#pane-side [aria-selected="true"]');
    const infoButton = main.querySelector('[data-testid="conversation-info-header-button"]');
    const isGroup = /@g\.us$/.test(jid) || /grup bilgisi|group info/i.test(`${infoButton?.getAttribute("aria-label") || ""} ${infoButton?.getAttribute("title") || ""}`);
    return { main, name, key: jid || `contact:${name}`, ids, selection, isGroup, phone: isGroup ? "" : jidPhone(jid) || phone(name) };
  }
  function sameChat(a, b) {
    if (!a || !b || a.key !== b.key || a.name !== b.name) return false;
    // Modern message ids no longer contain the chat jid. Reject disjoint conversations,
    // including two contacts with the same display name. Long history jumps also reset.
    if (a.key.startsWith("contact:") && a.ids?.length && b.ids?.length && !a.ids.some(id => b.ids.includes(id))) return false;
    return true;
  }
  function direction(row) {
    if (row.matches('.message-out') || row.querySelector('.message-out,[data-testid="tail-out"]')) return "outgoing";
    if (row.matches('.message-in') || row.querySelector('.message-in,[data-testid="tail-in"]')) return "incoming";
    if (/^(true|false)_/.test(row.getAttribute("data-id") || "")) return row.getAttribute("data-id").startsWith("true_") ? "outgoing" : "incoming";
    const meta = row.querySelector('[data-testid="msg-meta"]');
    if (meta?.querySelector('[data-icon="msg-check"],[data-icon="msg-dblcheck"],[data-icon="msg-time"]')
      || [...(meta?.querySelectorAll('[aria-label]') || [])].some(el => /^\s*(okundu|iletildi|teslim edildi|gönderildi|gönderiliyor|read|delivered|sent|pending)\s*$/i.test(el.getAttribute("aria-label")))) return "outgoing";
    // WhatsApp's current bubbles use flex alignment instead of message-in/out classes.
    const bubble = row.querySelector('[data-testid="msg-container"]') || row;
    let node = bubble;
    while (node && row.contains(node)) {
      const style = node.ownerDocument.defaultView?.getComputedStyle?.(node);
      if (style?.alignItems === "flex-end" || style?.alignSelf === "flex-end" || style?.justifyContent === "flex-end") return "outgoing";
      if (style?.alignItems === "flex-start" || style?.alignSelf === "flex-start" || style?.justifyContent === "flex-start") return "incoming";
      node = node.parentElement;
    }
    return null;
  }
  function readMessages(current) {
    const main = current.main, seen = new Set();
    const modern = [...main.querySelectorAll('[data-testid^="conv-msg-"]')];
    const rows = modern.length ? modern : [...main.querySelectorAll('.message-in,.message-out')];
    return rows.map(row => {
      const container = row.hasAttribute("data-id") ? row : row.closest("[data-id]") || row.querySelector("[data-id]");
      const id = container?.getAttribute("data-id") || row.getAttribute("data-testid")?.slice(9);
      if (!id || seen.has(id)) return null;
      seen.add(id);
      const nodes = [...row.querySelectorAll('.selectable-text,[data-testid="selectable-text"]')].filter(n =>
        !n.parentElement?.closest('.selectable-text,[data-testid="selectable-text"]')
        && !n.closest('[data-testid^="quoted-"],[data-testid="quoted-message"],[data-testid^="link-preview"]'));
      const content = nodes.map(text).filter(Boolean).join("\n");
      const side = direction(row);
      if (!content || !side) return null;
      return { id, direction: side, text: content,
        timestamp: (row.querySelector('[data-pre-plain-text]')?.getAttribute("data-pre-plain-text") || row.getAttribute("data-pre-plain-text") || "").slice(0, 100) };
    }).filter(Boolean).slice(-60);
  }
  function contactDrawer(doc) {
    const drawer = doc.querySelector('[data-testid="drawer-right"]');
    return drawer?.querySelector('[data-testid="section-about-and-phone-number"],[data-testid="contact-info-secondary-title"],[data-testid~="contact-info-subtitle"]') ? drawer : null;
  }
  function drawerMatchesContact(doc, current) {
    const drawer = contactDrawer(doc);
    if (!drawer || !current) return false;
    const names = [...drawer.querySelectorAll('[data-testid="business-top-card-name-title"],[data-testid~="contact-info-subtitle"],h2')]
      .filter(el => !el.closest('[data-testid="contact-info-header"]')).map(contactName);
    return names.includes(current.name.normalize("NFKC").trim().replace(/\s+/g, " "));
  }
  function drawerPhone(doc) {
    const drawer = contactDrawer(doc);
    // Regular contacts expose their phone in the secondary title, while business
    // contacts put it in the separate About/Phone block.
    for (const el of drawer?.querySelectorAll('[data-testid="contact-info-secondary-title"],[data-testid~="contact-info-subtitle"],a[href^="tel:"]') || []) {
      const number = phone(el.getAttribute("href") || text(el));
      if (number) return number;
    }
    const label = drawer?.querySelector('[data-testid="section-about-and-phone-number"]');
    // In current WhatsApp the test id labels the section heading, with the phone
    // rendered beside it inside the same small block, rather than inside the label.
    const section = label?.parentElement && label.parentElement !== drawer ? label.parentElement : label;
    if (!section) return "";
    for (const el of section.querySelectorAll('a[href^="tel:"],span,div')) {
      const result = phone(el.getAttribute("href") || text(el));
      if (result) return result;
    }
    return "";
  }
  const api = { readChat, readMessages, sameChat, phone, jidPhone, legacyChatId, direction, contactDrawer, drawerMatchesContact, drawerPhone, contactName };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PortalWhatsAppDOM = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
