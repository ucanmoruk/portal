import { getPortalUser } from "@/lib/portalYetki";
import { completeKysMesaj, commentKysGorev, archiveKysMesaj, createKysIletisim, deleteKysGorev, listKysIletisim, markAllKysIletisimRead, markKysIletisimRead, replyKysMesaj, unarchiveKysMesaj, updateKysGorev, updateKysGorevDetails } from "@/lib/kysIletisimStore";
import { parseMessageFiles, type MessageFile } from "@/lib/kysMessageFiles";

const fail=(message:string,status:number)=>Response.json({error:message},{status});
const access=(user:Awaited<ReturnType<typeof getPortalUser>>)=>user&&(user.isAdmin||user.can("laboratuvar.kys")||user.can("laboratuvar.kys.iletisim")||user.keys.some(key=>key.startsWith("laboratuvar.kys.")));
export async function GET(){const user=await getPortalUser();if(!user)return fail("Yetkisiz erişim",401);if(!access(user))return fail("Bu bölüme erişim yetkiniz yok.",403);try{return Response.json(await listKysIletisim(user));}catch(e){return fail(e instanceof Error?e.message:"İletişim verileri alınamadı.",500);}}
export async function POST(request: Request) {
  const user = await getPortalUser();
  if (!user) return fail("Yetkisiz erişim", 401);
  if (!access(user)) return fail("Bu bölüme erişim yetkiniz yok.", 403);
  if (Number(request.headers.get("content-length")) > 11 * 1024 * 1024) return fail("Mesaj eklerinin toplamı en fazla 10 MB olabilir.", 413);
  try {
    let body: Record<string, unknown>;
    let files: MessageFile[] = [];
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await request.formData();
      body = JSON.parse(String(form.get("data") || "{}"));
      files = await parseMessageFiles(form.getAll("files"));
    } else body = await request.json();
    if (body.islem === "gorev-yorum") {
      if (files.length) return fail("Dosyalar yalnızca mesajlara eklenebilir.", 400);
      await commentKysGorev(Number(body.id), String(body.icerik || ""), user);
      return Response.json({ ok: true });
    }
    if (body.islem === "yanit") {
      await replyKysMesaj(Number(body.konusmaId), String(body.icerik || ""), user, files);
      return Response.json({ ok: true });
    }
    return Response.json(await createKysIletisim(body, user, files), { status: 201 });
  } catch (e) { return fail(e instanceof Error ? e.message : "Kayıt oluşturulamadı.", 400); }
}
export async function PATCH(request:Request){const user=await getPortalUser();if(!user)return fail("Yetkisiz erişim",401);if(!access(user))return fail("Bu bölüme erişim yetkiniz yok.",403);try{const body=await request.json();if(body.islem==="okundu")await markKysIletisimRead(Number(body.id),user);else if(body.islem==="tumunu-okundu")await markAllKysIletisimRead(user);else if(body.islem==="gorev")await updateKysGorev(Number(body.id),String(body.durum||""),user);else if(body.islem==="gorev-duzenle")await updateKysGorevDetails(Number(body.id),body,user);else if(body.islem==="mesaj-tamamla")await completeKysMesaj(Number(body.konusmaId),user);else if(body.islem==="mesaj-arsivle")await archiveKysMesaj(Number(body.konusmaId),user);else if(body.islem==="mesaj-arsivden-cikar")await unarchiveKysMesaj(Number(body.konusmaId),user);else throw new Error("Geçersiz işlem.");return Response.json({ok:true});}catch(e){return fail(e instanceof Error?e.message:"İşlem tamamlanamadı.",400);}}
export async function DELETE(request:Request){const user=await getPortalUser();if(!user)return fail("Yetkisiz erişim",401);if(!access(user))return fail("Bu bölüme erişim yetkiniz yok.",403);try{const body=await request.json();await deleteKysGorev(Number(body.id),user);return Response.json({ok:true});}catch(e){return fail(e instanceof Error?e.message:"Görev silinemedi.",400);}}
