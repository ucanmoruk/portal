import { projeRoute } from "@/lib/projeRoute";
import { readGorsel } from "@/lib/projeStore";

export function GET(_request: Request, { params }: { params: Promise<{ gorselId: string }> }) {
  return projeRoute(async () => {
    const { mime, data } = await readGorsel((await params).gorselId);
    return new Response(new Uint8Array(data), { headers: {
      "Content-Type": mime,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    } });
  });
}
