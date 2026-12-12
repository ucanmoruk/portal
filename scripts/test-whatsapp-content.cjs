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
const context = vm.createContext({document,window,console,queueMicrotask,
  MutationObserver:class {constructor(fn){this.inner=new window.MutationObserver(fn);observers.push(this);} observe(...args){this.inner.observe(...args);} disconnect(){this.inner.disconnect();}},
  setTimeout(fn,ms){const timer=setTimeout(fn,ms);timers.add(timer);return timer;},clearTimeout,
  chrome:{runtime:{sendMessage:async input=>{requests.push(input);return {ok:true};}}},
});
for(const file of ['core.js','dom.js','content.js'])vm.runInContext(fs.readFileSync(`extensions/whatsapp-assistant/${file}`,'utf8'),context);
const s=document.getElementById('unique-whatsapp-assistant').shadowRoot, $=id=>s.getElementById(id);
const wait=async predicate=>{for(let n=0;n<35;n++){if(predicate())return;await new Promise(r=>setTimeout(r,30));}throw new Error('UI condition timed out');};
(async()=>{
  $('toggle').click(); await wait(()=>$('phone').value==='+905000000000');
  assert.equal(opened,1);assert.equal(document.querySelector('[data-testid="drawer-right"]'),null);
  assert.equal($('messages').querySelectorAll('input').length,1);assert.equal(requests.length,0);
  $('latest').click();assert.equal($('count').textContent,'(1)');assert.equal($('messages').querySelector('input').checked,true);
  $('phone').value='+905111111111';$('phone').dispatchEvent(new window.Event('input'));$('rescan').click();
  assert.equal($('phone').value,'+905111111111');$('phone-read').click();assert.equal(opened,1);assert.equal($('phone').value,'+905111111111');
  $('draft').value='Eski sohbete ait taslak';$('consent').checked=true;
  number='+90 522 222 22 22';document.querySelector('header span').textContent='Başka Firma';
  document.getElementById('history').innerHTML='<div data-testid="conv-msg-OTHER" data-id="OTHER"><span data-testid="tail-in"></span><span data-testid="selectable-text">Yeni kişi mesajı.</span></div>';
  $('rescan').click();await wait(()=>$('phone').value==='+905222222222');
  assert.equal($('count').textContent,'(0)');assert.equal($('draft').value,'');assert.equal($('consent').checked,false);assert.equal($('company').value,'Başka Firma');assert.equal(requests.length,0);
  console.log('PASS WhatsApp UI: modern message selection, automatic phone retrieval/owned drawer close, manual phone preservation, chat-switch reset and no automatic server transmission.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{for(const o of observers)o.disconnect();for(const t of timers)clearTimeout(t);});
