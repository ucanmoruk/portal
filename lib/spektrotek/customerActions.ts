'use server';

import poolPromise from '@/lib/db';
import type { SktCustomer } from './types';
import { getPortalUser } from '@/lib/portalYetki';
import { findCompany } from './customerIdentity';
import { customerAliases, resolveCustomerId } from './customerAliases';
import { readCustomerBalances } from './customerBalance';
import { ensureCustomerWorkspace } from './customerWorkspace';
import { isNeonMigrated } from '@/lib/neonMigrationState';

async function authorize() {
  const user = await getPortalUser();
  if (!user?.can('spektrotek.musteriler') || !user.firmalar.includes('Spektrotek')) throw new Error('Bu işlem için yetkiniz yok.');
}


export type CustomerSort = 'name_asc' | 'name_desc' | 'requests_desc' | 'requests_asc' | 'balance_desc' | 'balance_asc';

export type CustomerFilter = {
  sort?: CustomerSort;
  search?: string;
  status?: string;
  page: number;
  limit: number;
};

type CustomerRow = {
  ID: number;
  RequestCount?: number | string | null;
  Ad?: string | null;
  Tur2?: string | null;
  Yetkili?: string | null;
  Telefon?: string | null;
  Email?: string | null;
  Web?: string | null;
  Adres?: string | null;
  VergiDairesi?: string | null;
  VergiNo?: string | null;
  Notlar?: string | null;
  Durum?: string | null;
};

export async function getCustomers(filter: CustomerFilter = { page: 1, limit: 15, status: 'Active' }) {
  try {
    await authorize();
    const pool = await poolPromise;

    let where = "Kimin IN ('Spektrotek','Semih')";

    const aliases = await customerAliases();
    if (aliases.length) where += ` AND ID NOT IN (${aliases.map(a=>Number(a.SourceID)).join(',')})`;
    if (filter.search) {
      where += ` AND (
        LOWER(ISNULL(Ad, '')) LIKE LOWER(@search)
        OR LOWER(ISNULL(Yetkili, '')) LIKE LOWER(@search)
        OR LOWER(ISNULL(Telefon, '')) LIKE LOWER(@search)
        OR LOWER(ISNULL(Email, '')) LIKE LOWER(@search)
      )`;
    }
    if (filter.status && filter.status !== 'All') {
      const statusVal = filter.status === 'Passive' ? 'Pasif' : 'Aktif';
      where += ` AND Durum = @status`;
      // We'll bind below
      void statusVal;
    } else if (!filter.status) {
      where += ` AND Durum = 'Aktif'`;
    }

    filter = { ...filter, page: Math.max(1, Math.floor(Number(filter.page) || 1)), limit: Math.min(10000, Math.max(1, Math.floor(Number(filter.limit) || 15))) };
    const offset = (filter.page - 1) * filter.limit;
    const balanceSort = filter.sort === 'balance_desc' || filter.sort === 'balance_asc';
    await ensureCustomerWorkspace();

    const req = pool.request()
      .input('offset', balanceSort ? 0 : offset)
      .input('limit', balanceSort ? 10000 : filter.limit);

    if (filter.search) req.input('search', `%${filter.search}%`);
    if (filter.status && filter.status !== 'All') {
      req.input('status', filter.status === 'Passive' ? 'Pasif' : 'Aktif');
    }

    const countReq = pool.request();
    if (filter.search) countReq.input('search', `%${filter.search}%`);
    if (filter.status && filter.status !== 'All') {
      countReq.input('status', filter.status === 'Passive' ? 'Pasif' : 'Aktif');
    }

    // Sort the full result set before paging. Only these fixed SQL expressions are accepted.
    const orders: Record<CustomerSort, string> = {
      balance_desc: 'Ad ASC, ID ASC',
      balance_asc: 'Ad ASC, ID ASC',
      name_asc: 'Ad ASC, ID ASC',
      name_desc: 'Ad DESC, ID ASC',
      requests_desc: 'ISNULL(requestStats.RequestCount, 0) DESC, Ad ASC, ID ASC',
      requests_asc: 'ISNULL(requestStats.RequestCount, 0) ASC, Ad ASC, ID ASC',
    };
    const orderBy = filter.sort && Object.hasOwn(orders, filter.sort) ? orders[filter.sort] : orders.name_asc;
    const [data, count, balances] = await Promise.all([
      req.query(`SELECT ID, Ad, Tur2, Yetkili, Telefon, Email, Web, Adres, VergiDairesi, VergiNo, Notlar, Durum,
          ISNULL(requestStats.RequestCount, 0) AS RequestCount
        FROM RootTedarikci customer WITH (NOLOCK)
        LEFT JOIN (SELECT FirmaID, COUNT(*) AS RequestCount FROM STalepListe WITH (NOLOCK) GROUP BY FirmaID) requestStats
          ON requestStats.FirmaID = customer.ID
        WHERE ${where}
        ORDER BY ${orderBy} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`),
      countReq.query(`SELECT COUNT(*) as total FROM RootTedarikci WITH (NOLOCK) WHERE ${where}`),
      readCustomerBalances(),
    ]);

    const customers: SktCustomer[] = (data.recordset as CustomerRow[]).map((r) => ({
      id: r.ID.toString(),
      name: r.Ad || 'İsimsiz',
      type: r.Tur2 || 'Tedarikçi',
      phone: r.Telefon || '',
      email: r.Email || '',
      web: r.Web || '',
      address: r.Adres || '',
      authorizedPerson: r.Yetkili || '',
      taxOffice: r.VergiDairesi || '',
      taxNumber: r.VergiNo || '',
      notes: r.Notlar || '',
      status: r.Durum === 'Pasif' ? 'Passive' : 'Active',
      requestCount: Number(r.RequestCount || 0),
      openBalance: balances.get(Number(r.ID)) ?? (balances.has(Number(r.ID)) ? null : 0),
    }));

    if (balanceSort) customers.sort((a, b) => {
      if (a.openBalance == null) return b.openBalance == null ? Number(a.id) - Number(b.id) : 1;
      if (b.openBalance == null) return -1;
      return (filter.sort === 'balance_desc' ? b.openBalance - a.openBalance : a.openBalance - b.openBalance) || a.name.localeCompare(b.name, 'tr') || Number(a.id) - Number(b.id);
    });
    return { customers: balanceSort ? customers.slice(offset, offset + filter.limit) : customers, totalCount: count.recordset[0].total as number };
  } catch (e) {
    console.error('getCustomers error:', e);
    return { customers: [], totalCount: 0, error: 'Müşteriler alınamadı. Yetki ve bağlantıyı kontrol edin.' };
  }
}

export async function addCustomer(data: Partial<SktCustomer>) {
  try {
    await authorize();
    if (!data.name?.trim() || data.name.length > 300) throw new Error('Firma adı zorunludur (en fazla 300 karakter).');
    const base = await poolPromise;
    const tx = await base.transaction();
    await tx.begin();
    try {
      const rows = (await tx.request().query(await isNeonMigrated() ? "SELECT ID,Ad,VergiNo FROM RootTedarikci WHERE Kimin IN ('Spektrotek','Semih') FOR UPDATE" : "SELECT ID,Ad,VergiNo FROM RootTedarikci WITH (UPDLOCK,HOLDLOCK) WHERE Kimin IN ('Spektrotek','Semih')")).recordset;
      const existing = findCompany(rows.map((r: CustomerRow) => ({ id: String(r.ID), name: r.Ad || '', taxNumber: r.VergiNo || '' })), data.name, data.taxNumber);
      if (existing) { await tx.commit(); return { success: true, customerId: String(await resolveCustomerId(Number(existing.id))), existing: true }; }
      const result = await tx.request()
        .input('Ad', data.name.trim()).input('Tur2', data.type || 'Müşteri')
        .input('Yetkili', data.authorizedPerson || '').input('Telefon', data.phone || '')
        .input('Email', data.email || '').input('Web', data.web || '').input('Adres', data.address || '')
        .input('VergiDairesi', data.taxOffice || '').input('VergiNo', data.taxNumber || '').input('Notlar', data.notes || '')
        .query(`INSERT INTO RootTedarikci(Ad,Tur2,Yetkili,Telefon,Email,Web,Adres,VergiDairesi,VergiNo,Notlar,Kimin,Durum)
          OUTPUT INSERTED.ID VALUES(@Ad,@Tur2,@Yetkili,@Telefon,@Email,@Web,@Adres,@VergiDairesi,@VergiNo,@Notlar,'Spektrotek','Aktif')`);
      const customerId = String(result.recordset[0].ID);
      await tx.commit();
      return { success: true, customerId, existing: false };
    } catch (error) { await tx.rollback(); throw error; }
  } catch {
    return { success: false, customerId: undefined, error: 'Firma kaydedilemedi; yetki ve mükerrer kayıtları kontrol edin.' };
  }
}

export async function updateCustomer(id: string, data: Partial<SktCustomer>) {
  try {
    await authorize();
    const pool = await poolPromise;
    if (await resolveCustomerId(Number(id)) !== Number(id)) return { success: false };
    if (!/^\d+$/.test(id)) return { success: false };
    if (data.name !== undefined && (!data.name.trim() || data.name.length > 300)) return { success: false };
    if (data.name !== undefined || data.taxNumber !== undefined) {
      const rows = (await pool.request().query("SELECT ID,Ad,VergiNo FROM RootTedarikci WHERE Kimin IN ('Spektrotek','Semih')")).recordset as CustomerRow[];
      const current = rows.find(r => String(r.ID) === id);
      if (!current) return { success: false };
      const others = rows.filter(r => String(r.ID) !== id).map(r => ({ id: String(r.ID), name: r.Ad || '', taxNumber: r.VergiNo || '' }));
      if (findCompany(others, data.name ?? current.Ad ?? '', data.taxNumber ?? current.VergiNo ?? '')) return { success: false };
    }
    const req = pool.request().input('ID', Number(id));
    const updates: string[] = [];
    if (data.name !== undefined)             { req.input('Ad', data.name); updates.push('Ad=@Ad'); }
    if (data.type !== undefined)             { req.input('Tur2', data.type); updates.push('Tur2=@Tur2'); }
    if (data.authorizedPerson !== undefined) { req.input('Yetkili', data.authorizedPerson); updates.push('Yetkili=@Yetkili'); }
    if (data.phone !== undefined)            { req.input('Telefon', data.phone); updates.push('Telefon=@Telefon'); }
    if (data.email !== undefined)            { req.input('Email', data.email); updates.push('Email=@Email'); }
    if (data.web !== undefined)              { req.input('Web', data.web); updates.push('Web=@Web'); }
    if (data.address !== undefined)          { req.input('Adres', data.address); updates.push('Adres=@Adres'); }
    if (data.taxOffice !== undefined)        { req.input('VergiDairesi', data.taxOffice); updates.push('VergiDairesi=@VergiDairesi'); }
    if (data.taxNumber !== undefined)        { req.input('VergiNo', data.taxNumber); updates.push('VergiNo=@VergiNo'); }
    if (data.notes !== undefined)            { req.input('Notlar', data.notes); updates.push('Notlar=@Notlar'); }
    if (data.status !== undefined) {
      req.input('Durum', data.status === 'Passive' ? 'Pasif' : 'Aktif');
      updates.push('Durum=@Durum');
    }
    if (updates.length > 0) {
      await req.query(`UPDATE RootTedarikci SET ${updates.join(',')} WHERE ID=@ID AND Kimin IN ('Spektrotek','Semih')`);
    }
    return { success: true };
  } catch (e) {
    console.error('updateCustomer error:', e);
    return { success: false };
  }
}

export async function deleteCustomer(id: string) {
  return updateCustomer(id, { status: 'Passive' });
}
