// Local synthetic browser fixture. No real customer, AI, database or WhatsApp access.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '../extensions/whatsapp-assistant');
const html = `<!doctype html><html lang="tr"><meta charset="utf-8"><title>WhatsApp Asistanı · Sentetik test</title>
<style>body{font:16px Arial;background:#eef2ef;color:#263e37;margin:35px;max-width:800px}header{padding:20px;background:#dce9e2}article{background:white;border-radius:12px;padding:16px;margin:15px 0}.message-out{background:#d8efdf}footer{background:white;padding:15px;margin-top:20px}[contenteditable]{border:1px solid #aaa;padding:15px;min-height:50px}button{padding:10px;margin:6px}</style>
<h1>WhatsApp Asistanı — sentetik test</h1><p>Bu sayfa gerçek WhatsApp değildir. Tüm yanıt ve kayıtlar sahte, sayfa belleğindedir.</p>
<button onclick="switchChat()">Başka sohbete geç</button><button onclick="addMessage()">Yeni mesaj ekle</button><button onclick="slowReply=!slowReply">Yavaş AI yanıtını aç/kapat</button>
<main id="main"><header><span title="Sentetik Müşteri">Sentetik Müşteri</span></header><div id="conversation">
<article class="message-in" data-id="false_905000000000@c.us_A"><div data-pre-plain-text="[10:00, 12.12.2026]"><span class="selectable-text">Merhaba, iki kozmetik ürün için analiz fiyatı almak istiyorum.</span></div></article>
<article class="message-out" data-id="true_905000000000@c.us_B"><div data-pre-plain-text="[10:01, 12.12.2026]"><span class="selectable-text">Merhaba, hangi analizlerle ilgileniyorsunuz?</span></div></article>
<article class="message-in" data-id="false_905000000000@c.us_C"><div data-pre-plain-text="[10:02, 12.12.2026]"><span class="selectable-text">Stabilite ve challenge testi. Numuneleri nasıl iletelim?</span></div></article>
</div><footer><div contenteditable="true" role="textbox" aria-label="WhatsApp mesajı"></div><button id="send" onclick="sendMessage()">Gönder</button></footer></main><p id="sent-count">Gönderilen: 0</p><pre id="calls">Sunucu işlemi: 0</pre>
<script>
let chatNumber=0,sentCount=0,calls=0,slowReply=false;const records=new Map();
function switchChat(){chatNumber++;const title=document.querySelector('header span');title.title='Başka Sentetik Müşteri';title.textContent=title.title;document.getElementById('conversation').innerHTML='<article class="message-in" data-id="false_905000000001@c.us_D"><div data-pre-plain-text="[11:00, 12.12.2026]"><span class="selectable-text">Güvenlilik raporu hakkında bilgi rica ediyorum.</span></div></article>';document.querySelector('[contenteditable]').textContent='';}
function addMessage(){const el=document.createElement('article');el.className='message-in';el.setAttribute('data-id','false_'+(chatNumber?'905000000001':'905000000000')+'@c.us_NEW'+Date.now());el.innerHTML='<span class="selectable-text">Ürün sayımız üç oldu, bilgi verebilir misiniz?</span>';document.getElementById('conversation').append(el);}
function sendMessage(){const editor=document.querySelector('[contenteditable]');if(!editor.innerText.trim())return;sentCount++;document.getElementById('sent-count').textContent='Gönderilen: '+sentCount;const el=document.createElement('article');el.className='message-out';el.setAttribute('data-id','true_'+(chatNumber?'905000000001':'905000000000')+'@c.us_SENT'+sentCount);const span=document.createElement('span');span.className='selectable-text';span.textContent=editor.innerText;el.append(span);document.getElementById('conversation').append(el);editor.textContent='';}
window.chrome=window.chrome||{};window.chrome.runtime={sendMessage:async message=>{calls++;document.getElementById('calls').textContent='Sunucu işlemi: '+calls+' · '+message.action;if(message.action==='status')return {ok:true,user:'Demo Personel'};if(message.action==='suggest'){await new Promise(r=>setTimeout(r,slowReply?5000:300));return {reply:'Merhaba, talebiniz için teşekkür ederiz. Numune gönderim bilgilerini paylaşabilmemiz için ürün türünü ve adetlerini iletebilir misiniz?'};}const key=JSON.stringify(message.payload.messages.map(m=>m.id));const created=!records.has(key);if(created)records.set(key,100+records.size);return {created,id:records.get(key),url:'/iletisim/unique-talep/'+records.get(key)};}};
</script><script src="/core.js"></script><script src="/dom.js"></script><script src="/content.js"></script></html>`;
http.createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.url === '/') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); return; }
  if (['/core.js', '/dom.js', '/content.js'].includes(req.url)) { res.setHeader('Content-Type', 'application/javascript; charset=utf-8'); res.end(fs.readFileSync(path.join(root, req.url.slice(1)))); return; }
  res.writeHead(404).end();
}).listen(4319, '127.0.0.1', () => console.log('Synthetic UI fixture: http://127.0.0.1:4319'));
