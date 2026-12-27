import { serviceUser } from '@/lib/spektrotek/http';
import { readService, servicePdf } from '@/lib/spektrotek/serviceStore';
export const runtime='nodejs';
export const maxDuration=120;
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
  if(!await serviceUser())return Response.json({error:'Yetkiniz yok.'},{status:403});
  try {
    const data=await readService(Number((await params).id));
    if(!data)return Response.json({error:'Servis raporu bulunamadı.'},{status:404});
    const pdf=await servicePdf(data);
    return new Response(new Uint8Array(pdf),{headers:{'Content-Type':'application/pdf','Content-Disposition':`inline; filename="Spektrotek-Servis-SR-${data.report.ID}.pdf"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }catch(error){console.error('[spektrotek-service-pdf]',error);return Response.json({error:'PDF oluşturulamadı. Lütfen tekrar deneyin.'},{status:503});}
}
