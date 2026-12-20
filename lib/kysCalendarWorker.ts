import { syncAllCalendars } from "@/lib/kysCalendarStore";
const state=globalThis as typeof globalThis&{kysCalendarTimer?:ReturnType<typeof setInterval>};
export function startKysCalendarWorker(){
  if(state.kysCalendarTimer)return;
  let busy=false;
  const tick=async()=>{if(busy||!process.env.GOOGLE_CALENDAR_CLIENT_ID)return;busy=true;try{await syncAllCalendars();}catch{console.error("[kys-calendar] Takvim eşitlemesi tamamlanamadı.");}finally{busy=false;}};
  state.kysCalendarTimer=setInterval(()=>void tick(),2*60000);state.kysCalendarTimer.unref();setTimeout(()=>void tick(),15000).unref();
}
