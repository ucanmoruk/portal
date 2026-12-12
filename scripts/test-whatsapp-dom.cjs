// Regression tests for WhatsApp's rendered DOM (synthetic messages/phones only).
const assert = require('node:assert/strict');
const { parseHTML } = require('linkedom');
const dom = require('../extensions/whatsapp-assistant/dom.js');
const doc = html => parseHTML(`<html><body>${html}</body></html>`).document;
const bubble = (id, side, body, extra = '') => `<div role="row"><div data-testid="conv-msg-${id}" data-id="${id}"><div data-testid="msg-container"><span data-testid="tail-${side}"></span><div data-pre-plain-text="[10:00, 12.12.2026] Müşteri:"><span data-testid="selectable-text">${body}</span></div>${extra}</div></div></div>`;
const modern = doc(`<aside id="pane-side"><div aria-selected="true"></div></aside><main id="main" data-testid="conversation-panel-wrapper"><header><span data-testid="conversation-info-header-chat-title">Örnek Firma</span><button data-testid="conversation-info-header-button" title="Kişi bilgisi"></button></header>
${bubble('ABC123','in','Analiz bilgisi istiyorum.')}${bubble('DEF456','out','Ürün adedini paylaşabilir misiniz?')}
${bubble('XYZ789','in','Üç ürün.', '<div data-testid="quoted-message"><span data-testid="selectable-text">Alıntı metni alınmamalı.</span></div><div data-testid="link-preview-container"><span class="selectable-text">Önizleme alınmamalı.</span></div>')}
<footer contenteditable="true">Taslak metni alınmamalı.</footer></main>`);
const chat = dom.readChat(modern);
assert.equal(chat.name, 'Örnek Firma'); assert.equal(chat.key, 'contact:Örnek Firma'); assert.equal(chat.phone, '');
const messages = dom.readMessages(chat);
assert.deepEqual(messages.map(m => [m.id,m.direction,m.text]), [['ABC123','incoming','Analiz bilgisi istiyorum.'],['DEF456','outgoing','Ürün adedini paylaşabilir misiniz?'],['XYZ789','incoming','Üç ürün.']]);
assert.equal(dom.sameChat(chat, dom.readChat(modern)), true);
assert.equal(dom.sameChat(chat,{...chat,ids:['OTHER-CONTACT']}), false);
assert.equal(dom.sameChat(chat,{...chat,ids:['XYZ789','NEW-MESSAGE']}), true);
assert.equal(dom.sameChat(chat,{...chat,name:'Başka kişi'}), false);
const old = doc(`<main id="main"><header><span title="Eski Firma"></span></header><div class="message-in" data-id="false_905000000000@c.us_A"><span class="selectable-text">Eski gelen</span></div><div class="message-out" data-id="true_905000000000@c.us_B"><span class="selectable-text">Eski giden</span></div></main>`);
assert.equal(dom.readChat(old).phone,'+905000000000');
assert.deepEqual(dom.readMessages(dom.readChat(old)).map(m=>m.direction),['incoming','outgoing']);
assert.equal(dom.jidPhone('123456789012345@lid'),''); assert.equal(dom.jidPhone('905000000000-123@g.us'),'');
assert.equal(dom.phone('+90 (500) 000 00 00'),'+905000000000'); assert.equal(dom.phone('Vergi No 1234567890'),''); assert.equal(dom.phone('17:35'),'');
const numbered=doc('<main id="main"><header><span title="+90 500 000 00 00"></span></header></main>');
assert.equal(dom.readChat(numbered).phone,'+905000000000');
const status=doc('<div role="row"><div data-testid="msg-container"><div data-testid="msg-meta"><span aria-label=" Teslim edildi "></span></div></div></div>');
assert.equal(dom.direction(status.querySelector('[role="row"]')),'outgoing');
const alignment=doc('<div role="row"><div data-align="flex-end"><div data-testid="msg-container"></div></div></div>');
alignment.defaultView.getComputedStyle = el => ({alignItems:el.getAttribute('data-align')||'normal'});
assert.equal(dom.direction(alignment.querySelector('[role="row"]')),'outgoing');
alignment.querySelector('[data-align]').setAttribute('data-align','flex-start'); assert.equal(dom.direction(alignment.querySelector('[role="row"]')),'incoming');
const contact=doc('<aside data-testid="drawer-right"><div data-testid="chat-info-drawer"><span>+90 511 111 11 11</span><section><div data-testid="section-about-and-phone-number">Hakkımda bilgisi ve telefon numarası</div><div><span>+90 500 000 00 00</span></div></section></div></aside>');
assert.equal(dom.drawerPhone(contact),'+905000000000');
contact.querySelector('section').remove();assert.equal(dom.drawerPhone(contact),'');
const regular=doc('<aside data-testid="drawer-right"><div data-testid="contact-info-header"><h2>Kişi bilgisi</h2></div><h2>Örnek <img alt="🙆🏼‍♀️"></h2><span data-testid="contact-info-subtitle selectable-text">Örnek <img alt="🙆🏼‍♀️"></span><div data-testid="contact-info-secondary-title"><span>+90 533 333 33 33</span></div></aside>');
assert.equal(dom.drawerPhone(regular),'+905333333333');
assert.equal(dom.drawerMatchesContact(regular,{name:'Örnek 🙆🏼‍♀️'}),true);
assert.equal(dom.drawerMatchesContact(regular,{name:'Başka kişi'}),false);
assert.equal(dom.drawerMatchesContact(regular,{name:'Örnek 🙆🏻‍♀️'}),false);
const emojiHeader=doc('<main id="main"><header><span data-testid="conversation-info-header-chat-title">Örnek <img alt="🙆🏼‍♀️"></span></header></main>');
assert.equal(dom.readChat(emojiHeader).name,'Örnek 🙆🏼‍♀️');
const group=doc('<main id="main"><header><span title="Laboratuvar grubu"></span><button data-testid="conversation-info-header-button" title="Grup bilgisi"></button></header></main>');
assert.equal(dom.readChat(group).isGroup,true);assert.equal(dom.readChat(group).phone,'');
console.log('PASS WhatsApp DOM: modern opaque IDs, in/out messages, legacy JIDs, quote/preview exclusion, same-name chat isolation, status/alignment fallback, contact-only phone extraction and group/LID protection.');
