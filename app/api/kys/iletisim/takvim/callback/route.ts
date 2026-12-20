import { cookies } from "next/headers";
import { getPortalUser } from "@/lib/portalYetki";
import { calendarAccess, connectCalendar } from "@/lib/kysCalendarStore";
export const runtime="nodejs";
export async function GET(request:Request){
  const jar=await cookies(),raw=jar.get("portal-calendar-oauth")?.value;jar.delete({name:"portal-calendar-oauth",path:"/api/kys/iletisim/takvim"});
  let result="error";
  try{const user=await getPortalUser(),params=new URL(request.url).searchParams,saved=JSON.parse(raw||"null");
    if(!calendarAccess(user)||!saved||saved.userId!==user.userId||saved.state!==params.get("state")||!params.get("code")||params.has("error"))throw new Error("Google yetkilendirmesi doğrulanamadı.");
    await connectCalendar(user,params.get("code")!,saved.verifier);result="connected";
  }catch{ /* No authorization codes or provider details in URLs/logs. */ }
  return Response.redirect(new URL(`/laboratuvar/kys/iletisim?sekme=gorev&gorunum=takvim&takvim=${result}`,process.env.NEXTAUTH_URL || new URL(request.url).origin));
}
