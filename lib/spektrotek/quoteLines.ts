import { cosmoPool } from '@/lib/db';
import type { SktQuoteItem,SktQuote } from './types';
import type mssql from 'mssql';
let ready:Promise<void>|undefined;
export function ensureQuoteLines(){return ready??=(async()=>{await (await cosmoPool).request().query(`CREATE TABLE IF NOT EXISTS ng_skt_quote_line (DetailID INT PRIMARY KEY,QuoteID INT NOT NULL,Name VARCHAR(500) NOT NULL,Code VARCHAR(150),Brand VARCHAR(200),CatalogID INT NULL,Note TEXT,KEY IX_QuoteID (QuoteID)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci`);})().catch(e=>{ready=undefined;throw e;});}
export async function writeQuoteLines(tx:mssql.Transaction,quoteId:string,data:Partial<SktQuote>,items:SktQuoteItem[]) {
 if(items.length>100)throw new Error('En fazla 100 kalem ekleyin.');
 for(const item of items){if(!Number.isFinite(item.quantity)||item.quantity<=0||!Number.isFinite(item.price)||item.price<0||!Number.isFinite(item.vatRate)||item.vatRate<0||item.vatRate>100)throw new Error('Kalem miktarı, fiyatı veya KDV oranı geçersiz.');}
 const subtotal=items.reduce((sum,r)=>sum+r.quantity*r.price,0),discount=Number(data.discount||0);
 if(!Number.isFinite(discount)||discount<0||discount>subtotal)throw new Error('İskonto geçersiz.');
 const vat=items.reduce((sum,r)=>sum+r.quantity*r.price*r.vatRate/100,0),total=subtotal-discount+vat;
 await tx.request().input('ID',quoteId).input('Currency',data.currency||'EUR').input('Notes',data.notes||'').input('Amount',total).input('Discount',discount).input('Status',data.status||'Hazırlanıyor').query('UPDATE STeklifListe SET ParaBirimi=@Currency,TeklifNot=@Notes,Toplam=@Amount,Iskonto=@Discount,GenelDurum=@Status WHERE ID=@ID');
 await tx.request().input('ID',quoteId).query('DELETE FROM ng_skt_quote_line WHERE QuoteID=@ID');
 await tx.request().input('ID',quoteId).query('DELETE FROM STeklifDetay WHERE TeklifID=@ID');
 for(const item of items){const amount=item.quantity*item.price,vatAmount=amount*item.vatRate/100;
  const result=await tx.request().input('Quote',quoteId).input('Stock',item.catalogId?0:item.productId||0).input('Description',item.description||item.productName||'').input('Qty',item.quantity).input('Unit',item.unit||'Adet').input('Price',item.price).input('Vat',item.vatRate).input('Amount',amount).input('VatAmount',vatAmount).input('Total',amount+vatAmount).query(`INSERT INTO STeklifDetay (TeklifID,StokID,StokDurumu,Miktar,Birim,Fiyat,KDV,Tutar,KDVTutar,GTutar) OUTPUT INSERTED.ID VALUES (@Quote,@Stock,@Description,@Qty,@Unit,@Price,@Vat,@Amount,@VatAmount,@Total)`);
  await tx.request().input('Detail',result.recordset[0].ID).input('Quote',quoteId).input('Name',(item.productName||item.description||'Manuel kalem').slice(0,500)).input('Code',(item.productCode||'').slice(0,150)).input('Brand',(item.brand||'').slice(0,200)).input('Catalog',item.catalogId||null).input('Note',(item.note||'').slice(0,4000)).query('INSERT INTO ng_skt_quote_line (DetailID,QuoteID,Name,Code,Brand,CatalogID,Note) VALUES (@Detail,@Quote,@Name,@Code,@Brand,@Catalog,@Note)');
 }
}
