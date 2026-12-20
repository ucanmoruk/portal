import { notFound,redirect } from 'next/navigation';
import Link from 'next/link';
import { getPortalUser } from '@/lib/portalYetki';
import { getQuote,getQuoteItems } from '@/lib/spektrotek/quoteActions';
import { DEFAULT_QUOTE_NOTES } from '@/lib/spektrotek/quoteTerms';
import { requestFormMarkup } from '@/lib/kysRequestForm';
import { REQUEST_FORM_CSS } from '@/lib/kysRequestFormStyle';
import PrintButton from '@/app/kys-talep-yazdir/[id]/PrintButton';
import styles from '@/app/kys-talep-yazdir/[id]/print.module.css';
export default async function QuotePrint({params}:{params:Promise<{id:string}>}) {
 const user=await getPortalUser();if(!user)redirect('/login');if(!user.can('spektrotek.teklifler')||!user.firmalar.includes('Spektrotek'))return <p>Yetkiniz yok.</p>;
 const {id}=await params;if(!/^\d+$/.test(id))notFound();
 const [quote,items]=await Promise.all([getQuote(id),getQuoteItems(id)]);if(!quote)notFound();
 return <main className="kys-request-form-page"><div className={styles.toolbar}><Link href={`/laboratuvar/spektrotek/teklifler/${id}`}>← Teklife dön</Link><PrintButton english={false}/></div><style>{REQUEST_FORM_CSS}</style><div dangerouslySetInnerHTML={{__html:requestFormMarkup({talepNo:`${quote.quoteNo}/${quote.rev||0}`,seri:'Spektrotek',talepTuru:'Sipariş',firmaAdi:[quote.customerName,quote.customerAddress,quote.customerEmail].filter(Boolean).join('\n'),olusturmaTarihi:quote.date?new Date(quote.date).toISOString():null,notlar:quote.notes?.trim()?quote.notes:DEFAULT_QUOTE_NOTES,kalemler:items.map(item=>({kod:item.productCode,malzemeAdi:item.productName||item.description||'',ozellik:item.description!==item.productName?item.description:'',marka:item.brand,kullaniciNotu:item.note,miktar:item.quantity,birim:item.unit,unitPrice:item.price,vatRate:item.vatRate}))},{documentTitle:'Fiyat Teklifi',numberLabel:'Teklif No',financial:{currency:quote.currency||'EUR',discount:quote.discount||0}})}}/></main>;
}
