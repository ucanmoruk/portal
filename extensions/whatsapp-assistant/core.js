(function (root) {
  const api = {
    chatKey(name, messageId) {
      const chat = /^(?:true|false)_(.+?)_/.exec(messageId || "");
      return chat ? chat[1] : `name:${name}`;
    },
    checkedMessages(messages, selected) {
      const result = messages.filter(m => selected.has(m.id));
      if (!result.length) throw new Error("Önce en az bir mesaj seçin.");
      if (result.length > 30 || result.reduce((n, m) => n + m.text.length, 0) > 9000) throw new Error("En fazla 30 mesaj ve toplam 9000 karakter seçebilirsiniz.");
      if (result.some(m => m.text.length > 4000)) throw new Error("Bir mesaj 4000 karakteri geçiyor. Daha kısa mesajlar seçin.");
      return result;
    },
    // Context only: recent loaded conversation so replies do not repeat answered
    // questions. Newest messages win the character budget; selected ones are sent separately.
    historyFor(messages, selected, limit = 40, budget = 12000) {
      const result = [];
      let used = 0;
      for (const m of messages.filter(m => !selected.has(m.id)).slice(-limit).reverse()) {
        const text = m.text.length > 1500 ? `${m.text.slice(0, 1499)}…` : m.text;
        if (used + text.length > budget) break;
        used += text.length; result.unshift({ id: m.id, direction: m.direction, text, timestamp: m.timestamp });
      }
      return result;
    },
    // Incoming messages after our last outgoing message: what is still waiting for a reply.
    unanswered(messages, limit = 10) {
      const start = messages.map(m => m.direction).lastIndexOf("outgoing") + 1;
      return messages.slice(start).filter(m => m.direction === "incoming").slice(-limit).map(m => m.id);
    },
    sameChat(a, b) { return !!a && !!b && a.key === b.key && a.name === b.name; },
    welcome: "Merhaba, Unique Analyse ile iletişime geçtiğiniz için teşekkür ederiz. Size nasıl yardımcı olabiliriz? İlgilendiğiniz hizmeti ve ürün bilgilerinizi paylaşabilir misiniz?",
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PortalWhatsAppCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
