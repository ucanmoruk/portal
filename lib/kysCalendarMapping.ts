import { createHash } from "node:crypto";

export type CalendarTask = { id:number; baslik:string; icerik:string; durum:string; baslangicTarihi:string|null; bitisTarihi:string|null; terminTarihi:string|null; olusturanId:string; aliciId:string };
export type CalendarEvent = { id:string; etag?:string; status?:string; summary?:string; description?:string; start?:{date?:string;dateTime?:string}; end?:{date?:string;dateTime?:string}; extendedProperties?:{private?:Record<string,string>} };
export const hashTask = (task:CalendarTask) => createHash("sha256").update(JSON.stringify([task.baslik,task.icerik,task.durum,task.baslangicTarihi?.slice(0,10),task.bitisTarihi?.slice(0,10),task.terminTarihi?.slice(0,10)])).digest("hex");
export const shiftDay = (day:string, amount:number) => new Date(new Date(`${day}T00:00:00Z`).getTime()+amount*86400000).toISOString().slice(0,10);
function localDay(value:string) { return new Date(value).toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"}); }
export function eventTaskDates(event:CalendarEvent) {
  const start=event.start?.date || (event.start?.dateTime ? localDay(event.start.dateTime) : "");
  // Google all-day end is exclusive; midnight timed events also end on the previous day.
  const end=event.end?.date ? shiftDay(event.end.date,-1) : event.end?.dateTime ? localDay(new Date(new Date(event.end.dateTime).getTime()-1).toISOString()) : start;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||end<start)throw new Error("Takvim etkinliğinin tarihleri geçersiz.");
  return { start, end };
}
export function taskEvent(task:CalendarTask, previous?:CalendarEvent) {
  const start=(task.baslangicTarihi||task.terminTarihi)?.slice(0,10);
  const end=(task.bitisTarihi||task.terminTarihi)?.slice(0,10);
  if(!start||!end)throw new Error("Görev tarihleri eksik.");
  const sameDates=previous?.start && previous?.end && (()=>{try{const d=eventTaskDates(previous);return d.start===start&&d.end===end;}catch{return false;}})();
  return {summary:task.baslik,description:task.icerik,start:sameDates?previous.start:{date:start},end:sameDates?previous.end:{date:shiftDay(end,1)},extendedProperties:{private:{...previous?.extendedProperties?.private,portalStatus:task.durum}}};
}
