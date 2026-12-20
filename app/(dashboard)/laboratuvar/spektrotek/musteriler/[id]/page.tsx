import { notFound, redirect } from 'next/navigation';
import { getPortalUser } from '@/lib/portalYetki';
import { readCustomer } from '@/lib/spektrotek/customerWorkspace';
import { resolveCustomerId } from '@/lib/spektrotek/customerAliases';
import CustomerWorkspace from './CustomerWorkspace';
export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getPortalUser();
  if (!user) redirect('/login');
  if (!user.can('spektrotek.musteriler') || !user.firmalar.includes('Spektrotek')) return <p>Bu sayfaya erişim yetkiniz yok.</p>;
  const id = Number((await params).id);
  const canonical = await resolveCustomerId(id);
  if (canonical !== id) redirect(`/laboratuvar/spektrotek/musteriler/${canonical}`);
  if (!Number.isSafeInteger(id) || id <= 0 || !(await readCustomer(id))) notFound();
  return <CustomerWorkspace id={id} can={Object.fromEntries(['spektrotek.talepler','spektrotek.teklifler','spektrotek.servis','spektrotek.faturalar','laboratuvar.kys.talep-listesi'].map(key => [key,user.can(key)]))} />;
}
