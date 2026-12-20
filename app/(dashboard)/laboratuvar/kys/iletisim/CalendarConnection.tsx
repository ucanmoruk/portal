"use client";
import { useCallback, useEffect, useState } from "react";
type Status={configured:boolean;connected:boolean;lastSync:string|null;error:string|null};
export default function CalendarConnection({onSync}:{onSync:()=>Promise<void>}){
  const [status,setStatus]=useState<Status|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const refresh=useCallback(async()=>{try{const r=await fetch("/api/kys/iletisim/takvim"),j=await r.json();if(!r.ok)throw new Error(j.error);setStatus(j);}catch(e){setError(e instanceof Error?e.message:"Takvim bilgisi alınamadı.");}},[]);
  useEffect(()=>{void refresh();const timer=setInterval(()=>void refresh(),120000);return ()=>clearInterval(timer);},[refresh]);
  async function action(kind:"connect"|"sync"|"disconnect"){
    setBusy(true);setError("");try{const r=await fetch(`/api/kys/iletisim/takvim${kind==="connect"?"/connect":""}`,{method:kind==="disconnect"?"DELETE":"POST"}),j=await r.json();if(!r.ok)throw new Error(j.error);if(kind==="connect"){window.location.assign(j.url);return;}setStatus(j);await onSync();}catch(e){setError(e instanceof Error?e.message:"Takvim işlemi tamamlanamadı.");}finally{setBusy(false);}
  }
  return <section aria-label="Google ve iPhone takvim bağlantısı" style={{padding:16,border:"1px solid var(--color-border)",borderRadius:12,marginBottom:16}}>
    <strong>Google / iPhone Takvim</strong>
    <p>Google hesabınızdaki “Portal Görevler” takvimi iki yönlü eşitlenir. iPhone’da aynı Google hesabını ekleyip bu takvimi seçin. Buraya eklediğiniz etkinlikler size atanmış Rutin görevler olur.</p>
    <p>Görevler tarih aralığıyla aktarılır. Saatli etkinliklerin saatleri Google takviminde korunur. Takvimde etkinliği silmek görevi tamamlar. İki tarafta aynı anda değişiklik yapılırsa portaldaki değişiklik önceliklidir. Başkasının atadığı görevin ayrıntıları portal yetkilerine göre korunur.</p>
    {!status?.configured&&status&&<p>Bağlantı için yöneticinin Google Takvim kurulumunu tamamlaması gerekiyor.</p>}
    {status?.connected?<><p>Bağlı · Son eşitleme: {status.lastSync?new Date(status.lastSync).toLocaleString("tr-TR"):"Henüz yapılmadı"}. Otomatik eşitleme yaklaşık 2 dakikada bir çalışır.</p><button type="button" disabled={busy} onClick={()=>void action("sync")}>{busy?"İşleniyor…":"Şimdi eşitle"}</button>{" "}<button type="button" disabled={busy} onClick={()=>void action("connect")}>Google iznini yenile</button>{" "}<button type="button" disabled={busy} onClick={()=>void action("disconnect")}>Bağlantıyı kes</button><p>Bağlantıyı kesmek mevcut görevleri ve Google takvimini silmez.</p></>:<button type="button" disabled={busy||!status?.configured} onClick={()=>void action("connect")}>Google / iPhone Takvim’e bağla</button>}
    {(error||status?.error)&&<p role="alert">{error||status?.error}</p>}
  </section>;
}
