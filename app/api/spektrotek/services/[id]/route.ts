import { serviceUser } from '@/lib/spektrotek/http';
import { readService } from '@/lib/spektrotek/serviceStore';
import { serviceMailHistory } from '@/lib/spektrotek/serviceMail';
export const runtime='nodejs';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
  if(!await serviceUser())return Response.json({error:'Yetkiniz yok.'},{status:403});
  try {
    const data=await readService(Number((await params).id));
    if(!data)return Response.json({error:'Servis raporu bulunamadı.'},{status:404});
    return Response.json({...data,history:await serviceMailHistory(data.report.ID)},{headers:{'Cache-Control':'no-store'}});
  } catch {return Response.json({error:'Servis raporu alınamadı.'},{status:503});}
}
