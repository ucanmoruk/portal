import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { getPortalUser } from "@/lib/portalYetki";
import { calendarAccess, calendarConfig } from "@/lib/kysCalendarStore";
export const runtime="nodejs";
export async function POST(request:Request){
  const user=await getPortalUser();if(!calendarAccess(user))return Response.json({error:"Yetkisiz erişim"},{status:user?403:401});
  if(request.headers.get("origin")!==new URL(request.url).origin)return Response.json({error:"Geçersiz istek kaynağı."},{status:403});
  try{const config=calendarConfig(),state=randomBytes(32).toString("base64url"),verifier=randomBytes(32).toString("base64url");
    (await cookies()).set("portal-calendar-oauth",JSON.stringify({state,verifier,userId:user.userId}),{httpOnly:true,secure:new URL(config.redirectUri).protocol==="https:",sameSite:"lax",path:"/api/kys/iletisim/takvim",maxAge:600});
    const query=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirectUri,response_type:"code",scope:"https://www.googleapis.com/auth/calendar.app.created",access_type:"offline",prompt:"consent",state,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256"});
    return Response.json({url:`https://accounts.google.com/o/oauth2/v2/auth?${query}`});
  }catch(e){return Response.json({error:e instanceof Error?e.message:"Google bağlantısı başlatılamadı."},{status:400});}
}
