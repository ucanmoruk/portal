import { getPortalUser } from "@/lib/portalYetki";
import { calendarAccess, calendarStatus, disconnectCalendar, syncCalendar } from "@/lib/kysCalendarStore";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(){const user=await getPortalUser();if(!calendarAccess(user))return Response.json({error:"Yetkisiz erişim"},{status:user?403:401});try{return Response.json(await calendarStatus(user));}catch{return Response.json({error:"Takvim bilgileri alınamadı."},{status:500});}}
export async function POST(request:Request){return mutate(request,false);}
export async function DELETE(request:Request){return mutate(request,true);}
async function mutate(request:Request,disconnect:boolean){const user=await getPortalUser();if(!calendarAccess(user))return Response.json({error:"Yetkisiz erişim"},{status:user?403:401});if(request.headers.get("origin")!==new URL(request.url).origin)return Response.json({error:"Geçersiz istek kaynağı."},{status:403});try{if(disconnect)await disconnectCalendar(user);else await syncCalendar(user);return Response.json(await calendarStatus(user));}catch(e){return Response.json({error:e instanceof Error?e.message:"Takvim işlemi tamamlanamadı."},{status:400});}}
