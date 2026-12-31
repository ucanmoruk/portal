import { getPortalUser } from "@/lib/portalYetki";
import { getKysStockSource } from "@/lib/kysStockGallery";
import { getKysCertificateFile } from "@/lib/kysStore";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getPortalUser();
  if (!user) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });

  try {
    const id = Number((await params).id);
    if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Geçersiz sertifika kimliği" }, { status: 400 });
    const file = await getKysCertificateFile(id);
    const source = file && await getKysStockSource(Number(file.StokID));
    if (!source) return Response.json({ error: "Sertifika bulunamadı" }, { status: 404 });
    if (!user.firmalar.includes(source)) return Response.json({ error: "Bu stok için yetkiniz yok." }, { status: 403 });
    const data = Buffer.isBuffer(file.FileData) ? file.FileData : Buffer.from(file.FileData);
    const inline = new URL(request.url).searchParams.get("inline") === "1";
    return new Response(data, {
      headers: {
        "Content-Type": file.MimeType || "application/octet-stream",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.DosyaAdi || "sertifika")}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e: unknown) {
    return Response.json({ error: e instanceof Error ? e.message : "Sertifika indirilemedi." }, { status: 500 });
  }
}
