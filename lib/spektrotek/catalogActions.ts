'use server';
import { getPortalUser } from '@/lib/portalYetki';
import { listKysStocks } from '@/lib/kysStore';
import type { KysProduct } from '@/lib/kysProduct';
import type { SktProduct } from './types';
export async function getQuoteCatalog(search=''):Promise<SktProduct[]> {
 const user=await getPortalUser();if(!user?.can('spektrotek.teklifler')||!user.firmalar.includes('Spektrotek'))throw new Error('Yetkiniz yok.');
 const result=await listKysStocks({liste:'urun',search:search.slice(0,200),page:1,limit:100,allowedFirmalar:user.firmalar});
 return result.data.map((row:{id:number;kod:string;ad:string;birim:string;urun:KysProduct;malzemeTuru:string;stokMiktari:number})=>({id:String(row.id),code:row.kod,name:row.ad,unit:row.birim||'Adet',category:row.urun.kategori||row.malzemeTuru,brand:row.urun.marka,stock:row.stokMiktari,sellPrice:row.urun.satisFiyati??0,currency:row.urun.paraBirimi||'EUR',vat:row.urun.kdvOrani}));
}
