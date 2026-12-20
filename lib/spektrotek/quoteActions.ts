'use server';
import { DEFAULT_QUOTE_NOTES } from './quoteTerms';

import { ensureQuoteLines,writeQuoteLines } from './quoteLines';
import { getPortalUser } from '@/lib/portalYetki';
import { readCustomer } from './customerWorkspace';
import { resolveCustomerId } from './customerAliases';
import poolPromise from '@/lib/db';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { revalidatePath } from 'next/cache';
import type { SktQuote, SktQuoteItem } from './types';

export type QuoteFilter = {
  search?: string;
  status?: string;
  page: number;
  limit: number;
};

export type QuoteDetailFilter = {
  search?: string;
  page: number;
  limit: number;
};

export type QuoteDetailListItem = {
  id: string;
  quoteId: string;
  quoteNo: number | null;
  rev: number | null;
  date: Date;
  customerName: string;
  productName: string;
  productCode?: string;
  quantity: number;
  unitPrice: number;
  currency: string | null;
};

type QuoteRow = {
  ID: number;
  TeklifNo: number | null;
  Rev: number | null;
  TalepID: number | null;
  GercekTalepNo?: string | number | null;
  Tarih: Date;
  FirmaID: number | null;
  YetkiliID?: number | null;
  Toplam?: number | null;
  GenelDurum?: string | null;
  ParaBirimi?: string | null;
  TeklifNot?: string | null;
  Iskonto?: number | null;
  FirmaAdres?: string | null;
  FirmaAdi?: string | null;
  FirmaEmail?: string | null;
  YetkiliAdi?: string | null;
};

type QuoteItemRow = {
  ID: number;
  TeklifID: number;
  StokID: number;
  StokDurumu?: string | null;
  Miktar: number;
  Birim: string;
  Fiyat: number;
  KDV: number;
  Tutar: number;
  KDVTutar: number;
  GTutar: number;
  CatalogID?: number | null;
  Note?: string | null;
  StokKodu?: string | null;
  StokAdi?: string | null;
  Marka?: string | null;
};

type QuoteDetailRow = {
  ID: number;
  TeklifID: number;
  TeklifNo: number | null;
  Rev: number | null;
  Tarih: Date;
  FirmaAdi?: string | null;
  StokAdi?: string | null;
  StokKodu?: string | null;
  StokDurumu?: string | null;
  Miktar?: number | null;
  Fiyat?: number | null;
  ParaBirimi?: string | null;
};

export async function getQuotes(filter: QuoteFilter = { page: 1, limit: 15 }) {
  try {
    const pool = await poolPromise;
    let where = "Q.Durum = 'Aktif'";

    const req = pool.request();
    const countReq = pool.request();

    if (filter.search) {
      req.input('search', `%${filter.search}%`);
      countReq.input('search', `%${filter.search}%`);
      where += ` AND (CAST(Q.TeklifNo as NVARCHAR) LIKE @search OR C.Ad LIKE @search OR Q.GenelDurum LIKE @search)`;
    }
    if (filter.status) {
      req.input('status', filter.status);
      countReq.input('status', filter.status);
      where += ` AND Q.GenelDurum = @status`;
    }

    const offset = (filter.page - 1) * filter.limit;
    req.input('offset', offset).input('limit', filter.limit);

    const [data, count] = await Promise.all([
      req.query(`
        SELECT Q.ID, Q.TeklifNo, Q.Rev, Q.TalepNo as TalepID, T.TalepNo as GercekTalepNo,
               Q.Tarih, Q.FirmaID, Q.YetkiliID, Q.Toplam, Q.GenelDurum, Q.ParaBirimi,
               Q.TeklifNot, Q.Iskonto, C.Adres as FirmaAdres, C.Ad as FirmaAdi,
               U.Ad + ' ' + U.Soyad as YetkiliAdi
        FROM STeklifListe Q WITH (NOLOCK)
        LEFT JOIN RootTedarikci C WITH (NOLOCK) ON Q.FirmaID = C.ID
        LEFT JOIN RootKullanici U WITH (NOLOCK) ON Q.YetkiliID = U.ID
        LEFT JOIN STalepListe T WITH (NOLOCK) ON T.ID = Q.TalepNo
        WHERE ${where} ORDER BY Q.ID DESC
        OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
      `),
      countReq.query(`
        SELECT COUNT(*) as total FROM STeklifListe Q WITH (NOLOCK)
        LEFT JOIN RootTedarikci C WITH (NOLOCK) ON Q.FirmaID = C.ID
        WHERE ${where}
      `),
    ]);

    const quotes: SktQuote[] = (data.recordset as QuoteRow[]).map((r) => ({
      id: r.ID.toString(),
      quoteNo: r.TeklifNo,
      rev: r.Rev,
      requestId: r.TalepID,
      requestDisplayNo: r.GercekTalepNo ?? undefined,
      date: r.Tarih,
      customerId: r.FirmaID,
      customerName: r.FirmaAdi || '-',
      customerAddress: r.FirmaAdres || '',
      salesPersonId: r.YetkiliID,
      salesPersonName: r.YetkiliAdi || '-',
      amount: r.Toplam == null ? null : Number(r.Toplam),
      status: r.GenelDurum || 'Yeni Teklif',
      currency: r.ParaBirimi ?? null,
      notes: r.TeklifNot ?? undefined,
      discount: r.Iskonto == null ? null : Number(r.Iskonto),
    }));

    return { quotes, totalCount: count.recordset[0].total as number };
  } catch (e) {
    console.error('getQuotes error:', e);
    return { quotes: [], totalCount: 0 };
  }
}

export async function getQuote(id: string): Promise<SktQuote | null> {
  try {
    const pool = await poolPromise;
    const result = await pool.request().input('id', id).query(`
      SELECT Q.ID, Q.TeklifNo, Q.Rev, Q.TalepNo as TalepID, T.TalepNo as GercekTalepNo,
             Q.Tarih, Q.FirmaID, Q.YetkiliID, Q.Toplam, Q.GenelDurum, Q.ParaBirimi,
             Q.TeklifNot, Q.Iskonto, C.Adres as FirmaAdres, C.Ad as FirmaAdi,
             C.Email as FirmaEmail, U.Ad + ' ' + U.Soyad as YetkiliAdi
      FROM STeklifListe Q WITH (NOLOCK)
      LEFT JOIN RootTedarikci C WITH (NOLOCK) ON Q.FirmaID = C.ID
      LEFT JOIN RootKullanici U WITH (NOLOCK) ON Q.YetkiliID = U.ID
      LEFT JOIN STalepListe T WITH (NOLOCK) ON T.ID = Q.TalepNo
      WHERE Q.ID = @id
    `);
    if (!result.recordset.length) return null;
    const r = result.recordset[0] as QuoteRow;
    return {
      id: r.ID.toString(), quoteNo: r.TeklifNo, rev: r.Rev,
      requestId: r.TalepID, requestDisplayNo: r.GercekTalepNo ?? undefined,
      date: r.Tarih, customerId: r.FirmaID,
      customerName: r.FirmaAdi || '-', customerAddress: r.FirmaAdres || '',
      customerEmail: r.FirmaEmail || '',
      salesPersonId: r.YetkiliID, salesPersonName: r.YetkiliAdi || '-',
      amount: r.Toplam == null ? null : Number(r.Toplam), status: r.GenelDurum || 'Yeni Teklif',
      currency: r.ParaBirimi ?? null, notes: r.TeklifNot ?? undefined, discount: r.Iskonto == null ? null : Number(r.Iskonto),
    };
  } catch (e) {
    console.error('getQuote error:', e);
    return null;
  }
}

export async function getQuoteItems(quoteId: string): Promise<SktQuoteItem[]> {
  try {
    await ensureQuoteLines();
    const pool = await poolPromise;
    const result = await pool.request().input('quoteId', quoteId).query(`
      SELECT D.ID, D.TeklifID, D.StokID, D.StokDurumu, D.Miktar, D.Birim,
             D.Fiyat, D.KDV, D.Tutar, D.KDVTutar, D.GTutar,
             COALESCE(L.Code,S.Kod) as StokKodu,COALESCE(L.Name,S.Ad,D.StokDurumu) as StokAdi,COALESCE(L.Brand,S.Marka) AS Marka,L.CatalogID,L.Note
      FROM STeklifDetay D WITH (NOLOCK)
      LEFT JOIN SStokListe S WITH (NOLOCK) ON D.StokID = S.ID
      LEFT JOIN ng_skt_quote_line L ON L.DetailID=D.ID
      WHERE D.TeklifID = @quoteId
    `);
    return (result.recordset as QuoteItemRow[]).map((r) => ({
      id: r.ID.toString(), quoteId: r.TeklifID.toString(),
      catalogId:r.CatalogID??undefined,note:r.Note||'',productId: r.StokID, productCode: r.StokKodu ?? undefined, productName: r.StokAdi ?? undefined,
      description: r.StokDurumu || r.StokAdi || '',
      brand: r.Marka ?? undefined, quantity: Number(r.Miktar), unit: r.Birim,
      price: Number(r.Fiyat), vatRate: Number(r.KDV), amount: Number(r.Tutar),
      vatAmount: Number(r.KDVTutar), totalAmount: Number(r.GTutar),
    }));
  } catch {
    return [];
  }
}

export async function getQuoteDetails(filter: QuoteDetailFilter = { page: 1, limit: 15 }) {
  try {
    await ensureQuoteLines();
    const pool = await poolPromise;
    let where = "Q.Durum = 'Aktif'";

    const req = pool.request();
    const countReq = pool.request();

    if (filter.search) {
      req.input('search', `%${filter.search}%`);
      countReq.input('search', `%${filter.search}%`);
      where += ` AND (
        CAST(Q.TeklifNo AS NVARCHAR) LIKE @search
        OR C.Ad LIKE @search
        OR COALESCE(L.Name,S.Ad) LIKE @search
        OR COALESCE(L.Code,S.Kod) LIKE @search
        OR D.StokDurumu LIKE @search
      )`;
    }

    const offset = (filter.page - 1) * filter.limit;
    req.input('offset', offset).input('limit', filter.limit);

    const [data, count] = await Promise.all([
      req.query(`
        SELECT
          D.ID, D.TeklifID, Q.TeklifNo, Q.Rev, Q.Tarih, Q.ParaBirimi,
          C.Ad as FirmaAdi,
          COALESCE(L.Name,S.Ad) as StokAdi,COALESCE(L.Code,S.Kod) as StokKodu,
          D.StokDurumu, D.Miktar, D.Fiyat
        FROM STeklifDetay D WITH (NOLOCK)
        INNER JOIN STeklifListe Q WITH (NOLOCK) ON D.TeklifID = Q.ID
        LEFT JOIN RootTedarikci C WITH (NOLOCK) ON Q.FirmaID = C.ID
        LEFT JOIN SStokListe S WITH (NOLOCK) ON D.StokID = S.ID
        LEFT JOIN ng_skt_quote_line L ON L.DetailID=D.ID
        WHERE ${where}
        ORDER BY Q.Tarih DESC, Q.ID DESC, D.ID ASC
        OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
      `),
      countReq.query(`
        SELECT COUNT(*) as total
        FROM STeklifDetay D WITH (NOLOCK)
        INNER JOIN STeklifListe Q WITH (NOLOCK) ON D.TeklifID = Q.ID
        LEFT JOIN RootTedarikci C WITH (NOLOCK) ON Q.FirmaID = C.ID
        LEFT JOIN SStokListe S WITH (NOLOCK) ON D.StokID = S.ID
        LEFT JOIN ng_skt_quote_line L ON L.DetailID=D.ID
        WHERE ${where}
      `),
    ]);

    const details: QuoteDetailListItem[] = (data.recordset as QuoteDetailRow[]).map((r) => ({
      id: r.ID.toString(),
      quoteId: r.TeklifID.toString(),
      quoteNo: r.TeklifNo,
      rev: r.Rev,
      date: r.Tarih,
      customerName: r.FirmaAdi || '-',
      productName: r.StokAdi || r.StokDurumu || '-',
      productCode: r.StokKodu ?? undefined,
      quantity: r.Miktar ?? 0,
      unitPrice: r.Fiyat ?? 0,
      currency: r.ParaBirimi ?? null,
    }));

    return { details, totalCount: count.recordset[0].total as number };
  } catch (e) {
    console.error('getQuoteDetails error:', e);
    return { details: [], totalCount: 0 };
  }
}

export async function updateQuoteStatus(id: string, newStatus: string) {
  try {
    const pool = await poolPromise;
    await pool.request().input('id', id).input('status', newStatus)
      .query(`UPDATE STeklifListe SET GenelDurum=@status WHERE ID=@id`);
    revalidatePath('/laboratuvar/spektrotek/teklifler');
    return { success: true };
  } catch (e) {
    console.error('updateQuoteStatus error:', e);
    return { success: false };
  }
}

export async function saveQuote(quoteId:string,data:Partial<SktQuote>,items:SktQuoteItem[]) {
 try {
  await ensureQuoteLines();const pool=await poolPromise;const tx=await pool.transaction();await tx.begin();
  try {await writeQuoteLines(tx,quoteId,data,items);await tx.commit();revalidatePath('/laboratuvar/spektrotek/teklifler');return {success:true};}
  catch(error){await tx.rollback();throw error;}
 }catch {return {success:false};}
}

export async function createCustomerQuote(customerId:number,data:Partial<SktQuote>,items:SktQuoteItem[]) {
 const user=await getPortalUser();if(!user?.can('spektrotek.teklifler')||!user.firmalar.includes('Spektrotek'))throw new Error('Yetkiniz yok.');
 customerId=await resolveCustomerId(customerId);if(!await readCustomer(customerId))throw new Error('Müşteri bulunamadı.');
 if(!items.length)throw new Error('En az bir teklif kalemi ekleyin.');
 await ensureQuoteLines();const pool=await poolPromise;const tx=await pool.transaction();await tx.begin();
 try {
  await tx.request().query('SELECT ID FROM STeklifListe FOR UPDATE');
  const result=await tx.request().input('Prefix',`${new Date().getFullYear()}%`).query('SELECT MAX(TeklifNo) AS MaxNo FROM STeklifListe WHERE CAST(TeklifNo AS VARCHAR) LIKE @Prefix');
  const number=Number(result.recordset[0].MaxNo||`${new Date().getFullYear()}0000`)+1;
  const inserted=await tx.request().input('No',number).input('Customer',customerId).input('User',Number(user.userId)).query(`INSERT INTO STeklifListe (TeklifNo,Rev,FirmaID,Tarih,YetkiliID,GenelDurum,Durum) OUTPUT INSERTED.ID VALUES (@No,0,@Customer,GETDATE(),@User,'Hazırlanıyor','Aktif')`);
  const id=String(inserted.recordset[0].ID);await writeQuoteLines(tx,id,{...data,notes:data.notes ?? DEFAULT_QUOTE_NOTES},items);await tx.commit();revalidatePath('/laboratuvar/spektrotek/teklifler');return {quoteId:id};
 }catch(error){await tx.rollback();throw error;}
}

export async function createRevision(currentQuoteId: string) {
  try {
    await ensureQuoteLines();
    const pool = await poolPromise;
    const transaction = await pool.transaction();
    await transaction.begin();
    try {
      const qResult = await transaction.request().input('id', currentQuoteId)
        .query(`SELECT * FROM STeklifListe WHERE ID=@id`);
      if (!qResult.recordset.length) throw new Error('Quote not found');
      const current = qResult.recordset[0];
      const newRev = (current.Rev || 0) + 1;

      const insertQ = await transaction.request()
        .input('teklifNo', current.TeklifNo)
        .input('rev', newRev)
        .input('talepNo', current.TalepNo)
        .input('firmaId', current.FirmaID)
        .input('tarih', new Date())
        .input('yetkiliId', current.YetkiliID)
        .input('notes', current.TeklifNot)
        .input('currency', current.ParaBirimi)
        .input('total', current.Toplam)
        .input('disk', current.Iskonto)
        .query(`INSERT INTO STeklifListe (TeklifNo, Rev, TalepNo, FirmaID, Tarih, YetkiliID, TeklifNot, ParaBirimi, Iskonto, Toplam, GenelDurum, Durum)
                OUTPUT INSERTED.ID
                VALUES (@teklifNo, @rev, @talepNo, @firmaId, @tarih, @yetkiliId, @notes, @currency, @disk, @total, 'Hazırlanıyor', 'Aktif')`);

      const newId = insertQ.recordset[0].ID;

      const itemsResult = await transaction.request().input('oldId', currentQuoteId)
        .query(`SELECT * FROM STeklifDetay WHERE TeklifID=@oldId`);

      for (const item of itemsResult.recordset) {
        const newLine = await transaction.request()
          .input('newId', newId).input('stokId', item.StokID).input('stokDurumu', item.StokDurumu)
          .input('miktar', item.Miktar).input('birim', item.Birim).input('fiyat', item.Fiyat)
          .input('kdv', item.KDV).input('tutar', item.Tutar).input('kdvTutar', item.KDVTutar).input('gTutar', item.GTutar)
          .query(`INSERT INTO STeklifDetay (TeklifID, StokID, StokDurumu, Miktar, Birim, Fiyat, KDV, Tutar, KDVTutar, GTutar) OUTPUT INSERTED.ID
                  VALUES (@newId, @stokId, @stokDurumu, @miktar, @birim, @fiyat, @kdv, @tutar, @kdvTutar, @gTutar)`);
        await transaction.request().input('Old',item.ID).input('New',newLine.recordset[0].ID).input('Quote',newId).query('INSERT INTO ng_skt_quote_line (DetailID,QuoteID,Name,Code,Brand,CatalogID,Note) SELECT @New,@Quote,Name,Code,Brand,CatalogID,Note FROM ng_skt_quote_line WHERE DetailID=@Old');
      }

      await transaction.request().input('id', currentQuoteId)
        .query(`UPDATE STeklifListe SET GenelDurum='Revize' WHERE ID=@id`);

      await transaction.commit();
      revalidatePath('/laboratuvar/spektrotek/teklifler');
      return { success: true, newQuoteId: newId };
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  } catch (e) {
    console.error('createRevision error:', e);
    return { success: false };
  }
}

export async function createQuoteFromRequest(requestId: string | number) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) throw new Error('Unauthorized');
    const salesPersonId = session.user.userId ? parseInt(session.user.userId) : 1;

    const pool = await poolPromise;
    const transaction = await pool.transaction();
    await transaction.begin();
    try {
      const currentYear = new Date().getFullYear();
      const maxResult = await transaction.request()
        .input('yearPrefix', currentYear.toString() + '%')
        .query(`SELECT MAX(TeklifNo) as MaxNo FROM STeklifListe WHERE CAST(TeklifNo as VARCHAR) LIKE @yearPrefix`);

      const maxNo = maxResult.recordset[0].MaxNo;
      const newQuoteNo = maxNo ? maxNo + 1 : parseInt(`${currentYear}0001`);

      const reqResult = await transaction.request().input('val', String(requestId).startsWith('db-') ? String(requestId).slice(3) : requestId)
        .query(`SELECT ID, FirmaID FROM STalepListe WHERE ${String(requestId).startsWith('db-') ? 'ID' : 'TalepNo'}=@val`);
      if (!reqResult.recordset.length) throw new Error('Request not found');
      const { FirmaID: firmaId, ID: requestDbId } = reqResult.recordset[0];

      const defaultNote = DEFAULT_QUOTE_NOTES;

      const insertResult = await transaction.request()
        .input('teklifNo', newQuoteNo).input('talepNo', requestDbId)
        .input('firmaId', firmaId).input('tarih', new Date())
        .input('yetkiliId', salesPersonId).input('note', defaultNote)
        .query(`INSERT INTO STeklifListe (TeklifNo, TalepNo, FirmaID, Tarih, YetkiliID, Rev, GenelDurum, Durum, TeklifNot)
                OUTPUT INSERTED.ID
                VALUES (@teklifNo, @talepNo, @firmaId, @tarih, @yetkiliId, 0, 'Hazırlanıyor', 'Aktif', @note)`);

      const newQuoteId = insertResult.recordset[0].ID;

      await transaction.request().input('requestId', requestDbId)
        .query(`UPDATE STalepListe SET Durum='Teklif İletildi' WHERE ID=@requestId`);

      await transaction.commit();
      revalidatePath('/laboratuvar/spektrotek/teklifler');
      return { success: true, quoteId: newQuoteId };
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  } catch (e) {
    console.error('createQuoteFromRequest error:', e);
    return { success: false };
  }
}

export async function getLatestQuoteIdByRequest(requestId: string): Promise<string | null> {
  try {
    const pool = await poolPromise;
    const result = await pool.request().input('val', String(requestId).startsWith('db-') ? String(requestId).slice(3) : requestId).query(`
      SELECT TOP 1 ID FROM STeklifListe
      WHERE TalepNo = (SELECT TOP 1 ID FROM STalepListe WHERE ${String(requestId).startsWith('db-') ? 'ID' : 'TalepNo'}=@val)
      ORDER BY TeklifNo DESC, Rev DESC
    `);
    return result.recordset.length ? result.recordset[0].ID.toString() : null;
  } catch {
    return null;
  }
}
