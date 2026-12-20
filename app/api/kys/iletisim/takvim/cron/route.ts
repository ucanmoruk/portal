import { timingSafeEqual } from "node:crypto";
import { syncAllCalendars } from "@/lib/kysCalendarStore";
export const runtime="nodejs";
export async function POST(request:Request){const secret=process.env.GOOGLE_CALENDAR_CRON_SECRET,value=request.headers.get("authorization")||"";if(!secret||value.length!==Buffer.byteLength(`Bearer ${secret}`)||!timingSafeEqual(Buffer.from(value),Buffer.from(`Bearer ${secret}`)))return Response.json({error:"Yetkisiz erişim"},{status:401});try{return Response.json(await syncAllCalendars());}catch{return Response.json({error:"Takvim eşitlemesi tamamlanamadı."},{status:500});}}
