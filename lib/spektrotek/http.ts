import { getPortalUser } from '@/lib/portalYetki';
export function isSpektrotekSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  return Boolean(origin && request.headers.get('sec-fetch-site') !== 'cross-site' &&
    (origin === new URL(request.url).origin || origin === 'https://lab.uniqueanalyse.com'));
}
export async function serviceUser() {
  const user = await getPortalUser();
  return user?.firmalar.includes('Spektrotek') && user.can('spektrotek.musteriler') && user.can('spektrotek.servis') ? user : null;
}
