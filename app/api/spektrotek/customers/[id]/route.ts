import { isSpektrotekSameOrigin } from '@/lib/spektrotek/http';
import { getPortalUser } from '@/lib/portalYetki';
import { readCustomerWorkspace, saveService } from '@/lib/spektrotek/customerWorkspace';
import { createRequest } from '@/lib/spektrotek/requestActions';
import { createQuoteFromRequest } from '@/lib/spektrotek/quoteActions';
import { createKysRequest } from '@/lib/kysStore';
import { cosmoPool } from '@/lib/db';

async function authorize() {
  const user = await getPortalUser();
  return user?.can('spektrotek.musteriler') && user.firmalar.includes('Spektrotek') ? user : null;
}
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await authorize();
  if (!user) return Response.json({ error: 'Yetkiniz yok.' }, { status: 403 });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: 'Geçersiz müşteri.' }, { status: 400 });
  try { return Response.json(await readCustomerWorkspace(id), { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return Response.json({ error: 'Müşteri bilgileri alınamadı.' }, { status: 503 }); }
}
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await authorize();
  if (!user) return Response.json({ error: 'Yetkiniz yok.' }, { status: 403 });
  if (!isSpektrotekSameOrigin(request)) return Response.json({ error: 'Geçersiz istek kaynağı.' }, { status: 403 });
  let id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: 'Geçersiz müşteri.' }, { status: 400 });
  try {
    const body = await request.json();
    if (body.kind === 'service') {
      if (!user.can('spektrotek.servis')) return Response.json({ error: 'Bu işlem için yetkiniz yok.' }, { status: 403 });
      const serviceId = await saveService(id, body, user.userId);
      return Response.json({ ok: true, serviceId });
    }
    const workspace = await readCustomerWorkspace(id);
    id = Number(workspace.customer.id);
    const permissions: Record<string, string> = { request: 'spektrotek.talepler', quote: 'spektrotek.teklifler', order: 'laboratuvar.kys.talep-listesi', service: 'spektrotek.servis' };
    if (!permissions[body.kind] || !user.can(permissions[body.kind])) return Response.json({ error: 'Bu işlem için yetkiniz yok.' }, { status: 403 });
    if (body.kind === 'order') {
      const orderId = await createKysRequest({ seri: 'Spektrotek', firmaAdi: workspace.customer.name, talepTuru: 'Sipariş',
        olusturanId: user.userId, olusturanAd: user.userName, notlar: String(body.order?.notlar || '').slice(0, 10000), teknikSartname:String(body.order?.teknikSartname||'').slice(0,10000),
        kalemler: Array.isArray(body.order?.kalemler) ? body.order.kalemler.map((r: { stokId?:string;malzemeAdi?:string;miktar?:string;kod?:string;birim?:string;ozellik?:string }) => ({ stokId:r.stokId?Number(r.stokId):null, malzemeAdi:String(r.malzemeAdi||'').slice(0,220),miktar:r.miktar||'',kod:String(r.kod||'').slice(0,80),birim:String(r.birim||'Adet').slice(0,40),ozellik:String(r.ozellik||'').slice(0,4000) })) : [],
      });
      await (await cosmoPool).request().input('Key', `kys:${orderId}`).input('Customer', id)
        .query('INSERT INTO SktCrmLink (SourceKey,CustomerID) VALUES (@Key,@Customer)');
      return Response.json({ ok: true, id: orderId });
    }
    if (body.kind === 'quote') {
      const requestRow = workspace.requests.find(r => `db-${r.ID}` === String(body.requestId));
      if (!requestRow) throw new Error('Bu müşteriye ait bir talep seçin.');
      const result = await createQuoteFromRequest(`db-${requestRow.ID}`);
      if (!result.success) throw new Error('Teklif oluşturulamadı.');
      return Response.json({ ok: true, quoteId: result.quoteId });
    }
    if (!String(body.subject || '').trim() || String(body.subject).length > 300 || String(body.description || '').length > 10000) throw new Error('Talep başlığını ve açıklama uzunluğunu kontrol edin.');
    const result = await createRequest({ customerId: String(id), subject: body.subject.trim(), description: body.description || '', dateCreated: new Date().toISOString().slice(0,10),
      priority: 'Orta', contactType: 'Telefon', category: 'Diğer', distributor: 'Diğer', status: 'Yeni Talep', assigneeId: user.userId });
    if (!result.success) throw new Error('Talep oluşturulamadı.');
    return Response.json({ ok: true, id: result.id });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Kayıt oluşturulamadı.' }, { status: 400 }); }
}
