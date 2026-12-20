require('./register-local-ts.cjs');const assert=require('node:assert/strict');const {requestFormMarkup}=require('../lib/kysRequestForm.ts');
const data={talepNo:'T-1',seri:'Spektrotek',talepTuru:'Sipariş',firmaAdi:'Firma <A>',olusturmaTarihi:'2026-12-19',kalemler:[{malzemeAdi:'Ürün <script>',miktar:2,birim:'Adet',unitPrice:10,vatRate:0}]};
const order=requestFormMarkup(data);assert(order.includes('Sipariş Formu'));assert(!order.includes('Birim fiyat'));
const quote=requestFormMarkup(data,{documentTitle:'Fiyat Teklifi',numberLabel:'Teklif No',financial:{currency:'EUR'}});assert(quote.includes('Fiyat Teklifi'));assert(quote.includes('Birim fiyat'));assert(quote.includes('20,00 EUR'));assert(quote.includes('&lt;script&gt;'));assert(!quote.includes('Ürün <script>'));assert(quote.includes('kys-request-form-table'));assert(quote.includes('Genel toplam'));
console.log('PASS: shared order layout, quote labels/totals, zero VAT, HTML escaping and unchanged default order mode.');

assert(!quote.includes('<dt>İskonto</dt>'));
assert(!quote.includes('<dt>Ara toplam</dt>'));
assert(quote.includes('<dt>Toplam</dt>'));
assert.equal((quote.match(/class="kys-request-form-totals"/g)||[]).length,1);
const discounted=requestFormMarkup({...data,kalemler:[{...data.kalemler[0],miktar:2,unitPrice:100,vatRate:20}]},{financial:{currency:'EUR',discount:10}});
assert(discounted.includes('<dt>İskonto</dt>'));
assert(discounted.includes('<dt>Ara toplam</dt><dd>190,00 EUR</dd>'));
assert(discounted.includes('<dt>Genel toplam</dt><dd>230,00 EUR</dd>'));
console.log('PASS: single totals box, conditional discount, subtotal and existing VAT arithmetic.');
