const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const { parseHTML } = require('linkedom');
const { document, window } = parseHTML('<html><body><main id="main"><header><span data-testid="conversation-info-header-chat-title">Örnek Firma</span><button data-testid="conversation-info-header-button" title="Kişi bilgisi"></button></header><div id="history"><div data-testid="conv-msg-ABC" data-id="ABC"><div data-testid="msg-container"><span data-testid="tail-in"></span><span data-testid="selectable-text">Analiz bilgisi istiyorum.</span></div></div></div></main></body></html>');
const timers = new Set(), observers = [], requests = [];
let number = '+90 500 000 00 00', opened = 0;
document.querySelector('header button').onclick = () => {
  opened++;
  const drawer = document.createElement('aside'); drawer.dataset.testid = 'drawer-right'; drawer.getBoundingClientRect = () => ({width:400});
  drawer.innerHTML = `<div data-testid="chat-info-drawer"><button aria-label="Kapat"></button><div data-testid="business-top-card-name-title">${document.querySelector('header span').textContent}</div><section><div data-testid="section-about-and-phone-number">Telefon numarası</div><span>${number}</span></section></div>`;
  drawer.querySelector('button').onclick = () => drawer.remove(); document.body.append(drawer);
};
window.innerWidth=1352;
const context = vm.createContext({document,window,console,queueMicrotask,Event:window.Event,
  MutationObserver:class {constructor(fn){this.inner=new window.MutationObserver(fn);observers.push(this);} observe(...args){this.inner.observe(...args);} disconnect(){this.inner.disconnect();}},
  setTimeout(fn,ms){const timer=setTimeout(fn,ms);timers.add(timer);return timer;},clearTimeout,
  chrome:{runtime:{id:'test-extension',sendMessage:async input=>{requests.push(input);return input.action==='suggest'?{reply:'Merhaba, teklif için ürün adedini paylaşır mısınız?',missingInfo:['ürün adedi']}:{ok:true};}}},
});
for(const file of ['core.js','dom.js','content.js'])vm.runInContext(fs.readFileSync(`extensions/whatsapp-assistant/${file}`,'utf8'),context);
const s=document.getElementById('unique-whatsapp-assistant').shadowRoot, $=id=>s.getElementById(id);
const wait=async predicate=>{for(let n=0;n<35;n++){if(predicate())return;await new Promise(r=>setTimeout(r,30));}throw new Error('UI condition timed out');};
(async()=>{
  $('toggle').click(); await wait(()=>$('phone').value==='+905000000000');
  // Docked beside the chat: WhatsApp's body is narrowed, the launcher hides; floating mode restores the page.
  assert(document.getElementById('unique-whatsapp-assistant-dock'));assert(s.querySelector('.shell').classList.contains('docked'));
  $('dock').click();assert.equal(document.getElementById('unique-whatsapp-assistant-dock'),null);$('dock').click();assert(document.getElementById('unique-whatsapp-assistant-dock'));
  assert.equal(opened,1);assert.equal(document.querySelector('[data-testid="drawer-right"]'),null);
  assert.equal($('messages').querySelectorAll('input').length,1);assert.equal(requests.length,0);
  $('latest').click();assert.equal($('count').textContent,'(1)');assert.equal($('messages').querySelectorAll('.message.picked').length,1);assert.equal($('messages').querySelector('input').checked,true);
  $('phone').value='+905111111111';$('phone').dispatchEvent(new window.Event('input'));$('rescan').click();
  assert.equal($('phone').value,'+905111111111');$('phone-read').click();assert.equal(opened,1);assert.equal($('phone').value,'+905111111111');
  $('draft').value='Eski sohbete ait taslak';
  number='+90 522 222 22 22';document.querySelector('header span').textContent='Başka Firma';
  document.getElementById('history').innerHTML='<div data-testid="conv-msg-OTHER" data-id="OTHER"><span data-testid="tail-in"></span><span data-testid="selectable-text">Yeni kişi mesajı.</span></div>';
  $('rescan').click();await wait(()=>$('phone').value==='+905222222222');
  assert.equal($('count').textContent,'(0)');assert.equal($('draft').value,'');assert.equal($('company').value,'Başka Firma');assert.equal(requests.length,0);
  // No selection: reply to incoming messages after our last outgoing one, older ones go as context.
  document.getElementById('history').innerHTML+='<div data-testid="conv-msg-OUT" data-id="OUT"><span data-testid="tail-out"></span><span data-testid="selectable-text">Merhaba, nasıl yardımcı olabiliriz?</span></div><div data-testid="conv-msg-NEW" data-id="NEW"><span data-testid="tail-in"></span><span data-testid="selectable-text">Fiyat alabilir miyim?</span></div>';
  $('rescan').click();assert.equal($('consent'),null);
  $('intent').value='Fiyatı teklifle ileteceğimizi söyleyelim';$('intent').dispatchEvent(new window.Event('input'));
  $('suggest').click();await wait(()=>$('draft').value.length>0);assert.equal($('suggest-status').hidden,false);assert($('suggest-status').textContent.includes('ürün adedi'));
  $('intent').dispatchEvent(new window.Event('input'));assert($('draft').value.length>0);
  const sent=requests.at(-1);assert.equal(sent.action,'suggest');assert.equal(JSON.stringify(sent.payload.messages.map(m=>m.id)),'["NEW"]');
  assert.equal(JSON.stringify(sent.payload.history.map(m=>m.id)),'["OTHER","OUT"]');assert.equal($('count').textContent,'(1)');assert($('notice').textContent.includes('ürün adedi'));
  // WhatsApp's editor applies inserted text asynchronously and execCommand may report false: no false warning.
  const footer=document.createElement('footer');footer.innerHTML='<div contenteditable="true" role="textbox"></div>';document.getElementById('main').append(footer);
  const box=footer.firstChild;box.focus=()=>{};if(!('innerText' in box))Object.defineProperty(window.HTMLElement.prototype,'innerText',{get(){return this.textContent;},configurable:true});
  window.getSelection=()=>({removeAllRanges(){},addRange(){}});document.createRange=()=>({selectNodeContents(){},collapse(){}});
  document.execCommand=(command,ui,text)=>{setTimeout(()=>{box.textContent=text;},120);return false;};
  $('insert').click();await wait(()=>$('draft-status').textContent.includes('aktarıldı'));assert.equal(box.textContent,$('draft').value.trim());footer.remove();
  $('draft').value='';$('copy').click();await wait(()=>$('draft-status').classList.contains('error'));assert($('draft-status').textContent.includes('Önce bir yanıt'));
  // Extension reloaded while WhatsApp stayed open: chrome.runtime is gone in this orphaned script.
  context.chrome.runtime=undefined;$('connect').click();await wait(()=>$('notice').textContent.includes('yenileyin'));assert($('notice').classList.contains('error'));
  console.log('PASS WhatsApp UI: modern message selection, automatic phone retrieval/owned drawer close, manual phone preservation, chat-switch reset, no automatic server transmission and unanswered-message reply with history context, no consent checkbox, auto-selected message highlighted, errors beside the button, docked layout, a refresh hint after an extension reload and asynchronous composer insertion.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{for(const o of observers)o.disconnect();for(const t of timers)clearTimeout(t);});
