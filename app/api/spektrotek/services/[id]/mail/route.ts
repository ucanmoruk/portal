import { isSpektrotekSameOrigin, serviceUser } from '@/lib/spektrotek/http';
import { readService } from '@/lib/spektrotek/serviceStore';
import { sendServiceMail } from '@/lib/spektrotek/serviceMail';
export const runtime='nodejs';
export const maxDuration=180;
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {
  const user=await serviceUser();
  if(!user)return Response.json({error:'Yetkiniz yok.'},{status:403});
  if(!isSpektrotekSameOrigin(request))return Response.json({error:'Geçersiz istek kaynağı.'},{status:403});
  if(Number(request.headers.get('content-length')||0)>40000)return Response.json({error:'Mesaj çok uzun.'},{status:413});
  try {
    const data=await readService(Number((await params).id));
    if(!data)return Response.json({error:'Servis raporu bulunamadı.'},{status:404});
    const raw=await request.text();
    if(Buffer.byteLength(raw,'utf8')>40000)return Response.json({error:'Mesaj çok uzun.'},{status:413});
    return Response.json(await sendServiceMail(data,JSON.parse(raw),user.userId));
  } catch(error){return Response.json({error:error instanceof Error?error.message:'Mail gönderilemedi.'},{status:400});}
}
