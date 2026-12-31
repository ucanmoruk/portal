import { stokHataYaniti, stokYazmaErisimi } from "@/lib/kysStokErisim";
import { addKysCertificate } from "@/lib/kysStore";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const erisim = await stokYazmaErisimi((await params).id);
    if ("hata" in erisim) return erisim.hata;
    const { id, user } = erisim;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "Dosya zorunludur." }, { status: 400 });
    if (file.type !== "application/pdf" && !file.name.toLocaleLowerCase("tr-TR").endsWith(".pdf")) {
      return Response.json({ error: "Yalnızca PDF sertifika yükleyebilirsiniz." }, { status: 400 });
    }
    const hareketId = Number(form.get("hareketId"));
    if (!Number.isInteger(hareketId) || hareketId <= 0) {
      return Response.json({ error: "Sertifikanın ait olduğu marka / lot kaydını seçin." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const certId = await addKysCertificate({
      stokId: id,
      hareketId,
      dosyaAdi: file.name,
      mimeType: file.type,
      fileData: buffer,
      yukleyenId: user.userId || null,
      yukleyenAd: user.userName,
    });
    return Response.json({ id: certId }, { status: 201 });
  } catch (e: unknown) {
    return stokHataYaniti(e, "Sertifika yüklenemedi.");
  }
}
