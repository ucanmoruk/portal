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
    sameChat(a, b) { return !!a && !!b && a.key === b.key && a.name === b.name; },
    welcome: "Merhaba, Unique Analyse ile iletişime geçtiğiniz için teşekkür ederiz. Size nasıl yardımcı olabiliriz? İlgilendiğiniz hizmeti ve ürün bilgilerinizi paylaşabilir misiniz?",
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PortalWhatsAppCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
