import { getPortalUser } from '@/lib/portalYetki';
import { syncRequestCustomers } from '@/lib/spektrotek/customerWorkspace';
export async function POST(request: Request) {
  const user = await getPortalUser();
  if (!user?.can('spektrotek.musteriler') || !user.firmalar.includes('Spektrotek')) return Response.json({ error: 'Yetkiniz yok.' }, { status: 403 });
  if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'Geçersiz istek kaynağı.' }, { status: 403 });
  try { return Response.json(await syncRequestCustomers()); }
  catch { return Response.json({ error: 'Firmalar eşleştirilemedi. Tekrar deneyin.' }, { status: 503 }); }
}
