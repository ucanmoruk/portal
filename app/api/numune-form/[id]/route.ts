import { groupMatchesWorkspace, checkNumuneWorkspace } from "@/lib/numuneWorkspace";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cosmoPool } from "@/lib/db";
import { nkrUgdTipFkColumn } from "@/lib/nkrUgdTipColumn";
import { hasNkrFormulTable, hasNkrLogTable, nkrHasColumn } from "@/lib/numuneFormTables";
import { loadLabUgdrTexts, saveLabUgdrTexts } from "@/lib/labUgdrStorage";
import { ensureDisRaporKodlari } from "@/lib/disKodAllocation";
import { getNkrEditLock } from "@/lib/nkrEditLock";
import { syncNkrCommercialReferences } from "@/lib/nkrCommercialReferenceSync";
import { getPortalUser } from "@/lib/portalYetki";
import { listNumuneFotoEk } from "@/lib/numuneFotoEk";

/** Mevcut ürün fotoğrafları: 1. sıra eski Fotograf kaydı, 2–5. sıralar NumuneFotoEk. */
async function listFotolar(nkrId: number, hasFirst: boolean, firstPath?: string | null) {
  const extra = await listNumuneFotoEk(nkrId).catch(() => [] as number[]);
  return [
    ...(hasFirst ? [{ sira: 1, url: firstPath || `/api/numune-form/${nkrId}/foto` }] : []),
    ...extra.filter(n => n > 1).map(n => ({ sira: n, url: `/api/numune-form/${nkrId}/foto/${n}` })),
  ];
}

// Onaylı raporda yalnız ticari evrak referansı değiştirilebilir; içerik kilidi korunur.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getPortalUser();
  if (!user) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });
  if (!user.can("laboratuvar.numune-takip") && !user.can("laboratuvar.numune-takip-lab")) {
    return Response.json({ error: "Numune güncelleme yetkiniz yok." }, { status: 403 });
  }
  const { id } = await params;
  const nkrId = Number(id);
  const body = await request.json().catch(() => null);
  const evrakNo = String(body?.evrakNo ?? "").trim();
  if (!Number.isSafeInteger(nkrId) || nkrId <= 0 || !/^\d+$/.test(evrakNo) || Object.keys(body || {}).some(key => key !== "evrakNo")) {
    return Response.json({ error: "Yalnız geçerli Evrak No gönderilmelidir." }, { status: 400 });
  }
  const pool = await cosmoPool;
    const workspaceError = await checkNumuneWorkspace(pool, request, nkrId);
    if (workspaceError) return workspaceError;
  const tx = await pool.transaction();
  await tx.begin();
  try {
    const previous = (await tx.request().input("id", nkrId).query(`SELECT Evrak_No, RaporNo FROM NKR WHERE ID = @id AND Durum = 'Aktif'`)).recordset[0];
    if (!previous) {
      await tx.rollback();
      return Response.json({ error: "Numune bulunamadı." }, { status: 404 });
    }
    await tx.request().input("id", nkrId).input("evrakNo", evrakNo).query(`UPDATE NKR SET Evrak_No = @evrakNo WHERE ID = @id`);
    await syncNkrCommercialReferences(tx, nkrId,
      { evrakNo: previous.Evrak_No, raporNo: previous.RaporNo },
      { evrakNo, raporNo: previous.RaporNo });
    await tx.commit();
    return Response.json({ ok: true, evrakNo });
  } catch (error: unknown) {
    await tx.rollback();
    return Response.json({ error: error instanceof Error ? error.message : "Evrak No güncellenemedi." }, { status: 500 });
  }
}

// Limit ve LOQ değerine göre Sonuç ve SonucEn otomatik hesapla
function computeSonucAuto(
  limit: string | null | undefined,
  loq:   string | null | undefined,
): { sonuc: string | null; sonucEn: string | null } {
  if (!limit) return { sonuc: null, sonucEn: null };
  const t = String(limit).trim();
  if (t === "Bulunmamalı") return { sonuc: "Tespit Edilmedi", sonucEn: "Not Detected" };
  if (t !== "" && !isNaN(Number(t))) {
    const loqVal = loq ? String(loq).trim() : "";
    const sonuc  = loqVal ? `< ${loqVal}` : "";
    return { sonuc, sonucEn: sonuc };
  }
  return { sonuc: null, sonucEn: null };
}

// Değerlendirme Türkçe → İngilizce çeviri
function computeDegerlendirmeEn(degerlendirme: string | null): string | null {
  if (!degerlendirme) return null;
  const t = degerlendirme.trim();
  if (t === "Uygun")       return "Pass";
  if (t === "Uygun Değil") return "Fail";
  if (t === "D.Y.")        return "N/A";
  return t;
}

// ----------------------------------------------------------------
// GET /api/numune-form/[id]
// Tam kaydı döner: NKR + NumuneDetay + NumuneX1 + NKR_Formul + Fotograf
// ----------------------------------------------------------------
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });

  const { id } = await params;
  const nkrId = parseInt(id);

  try {
    const pool = await cosmoPool;
    const workspaceError = await checkNumuneWorkspace(pool, request, nkrId);
    if (workspaceError) return workspaceError;
    const [ugdCol, doFormul] = await Promise.all([
      nkrUgdTipFkColumn(pool),
      hasNkrFormulTable(pool),
    ]);

    const nkrSql = ugdCol
      ? `SELECT n.*, f.Ad AS FirmaAd,
           t.Kategori AS UGDTip_Kategori, t.UrunTipi AS UGDTip_UrunTipi,
           t.UygulamaBolgesi, t.ADegeri
         FROM NKR n
         LEFT JOIN (SELECT ID, Firma_Adi AS Ad, Adres, Mail AS Email, Telefon, Vergi_Dairesi AS VergiDairesi, Vergi_No AS VergiNo, Yetkili FROM Firma) f ON f.ID = n.Firma_ID
         LEFT JOIN rUGDTip t       ON t.ID = n.[${ugdCol}]
         WHERE n.ID = @id AND n.Durum = 'Aktif'`
      : `SELECT n.*, f.Ad AS FirmaAd,
           CAST(NULL AS nvarchar(200)) AS UGDTip_Kategori,
           CAST(NULL AS nvarchar(500)) AS UGDTip_UrunTipi,
           CAST(NULL AS nvarchar(500)) AS UygulamaBolgesi,
           CAST(NULL AS nvarchar(200)) AS ADegeri
         FROM NKR n
         LEFT JOIN (SELECT ID, Firma_Adi AS Ad, Adres, Mail AS Email, Telefon, Vergi_Dairesi AS VergiDairesi, Vergi_No AS VergiNo, Yetkili FROM Firma) f ON f.ID = n.Firma_ID
         WHERE n.ID = @id AND n.Durum = 'Aktif'`;

    const [nkrRes, detayRes, hizmetlerRes, formulRes, fotoRes, textRows, editLock] = await Promise.all([
      pool.request().input("id", nkrId).query(nkrSql),
      pool.request().input("id", nkrId).query(`
        SELECT nd.*, p.Ad AS ProjeAd
        FROM NumuneDetay nd
        LEFT JOIN (SELECT ID, Firma_Adi AS Ad, Adres, Mail AS Email, Telefon, Vergi_Dairesi AS VergiDairesi, Vergi_No AS VergiNo, Yetkili FROM Firma) p ON p.ID = nd.ProjeID
        WHERE nd.RaporID = @id
      `),
      pool.request().input("id", nkrId).query(`
        SELECT x1.ID, x1.AnalizID, x1.Termin, x1.x3ID,
               s.Kod, s.Ad, s.Method AS Metot, s.Sure,
               ISNULL(p.Aciklama, '') AS PaketAd, x1.[Limit] AS [Limit], x1.Birim,
               ISNULL(x1.LimitEn, '') AS LimitEn,
               ISNULL(x1.BirimEn, '') AS BirimEn,
               ISNULL(x1.LOQ, '') AS LOQ,
               ISNULL(x1.LOQEn, '') AS LOQEn
        FROM NumuneX1 x1
        LEFT JOIN StokAnalizListesi s ON s.ID = x1.AnalizID
        LEFT JOIN NumuneX3 p          ON p.ID = x1.x3ID
        WHERE x1.RaporID = @id
        ORDER BY x1.ID
      `),
      doFormul
        ? pool.request().input("id", nkrId).query(
            "SELECT * FROM NKR_Formul WHERE NKRID = @id ORDER BY ID"
          )
        : Promise.resolve({ recordset: [] as any[] }),
      pool.request().input("id", nkrId).query(
        "SELECT Path FROM Fotograf WHERE RaporID = @id"
      ),
      loadLabUgdrTexts(pool, nkrId),
      getNkrEditLock(pool, nkrId),
    ]);

    const nkrRow = nkrRes.recordset[0];
    if (!nkrRow) return Response.json({ error: "Kayıt bulunamadı" }, { status: 404 });

    // Eski DB'lerde UGDTip_ID alanı Tip2 altında olabilir
    if (ugdCol === "Tip2" && nkrRow.UGDTip_ID == null && nkrRow.Tip2 != null) {
      nkrRow.UGDTip_ID = nkrRow.Tip2;
    }

    const raporMetinleri: Record<string, string> = {};
    for (const item of textRows) {
      const alan = String(item.Alan || "");
      const dil = String(item.Dil || "tr").toLowerCase();
      if (!alan) continue;
      const key = dil === "en" ? `${alan}En` : alan;
      raporMetinleri[key] = item.Metin == null ? "" : String(item.Metin);
    }

    return Response.json({
      nkr:       nkrRow,
      detay:     detayRes.recordset[0] || null,
      hizmetler: hizmetlerRes.recordset,
      formul:    formulRes.recordset,
      fotoPath:  fotoRes.recordset[0]?.Path || null,
      fotolar:   await listFotolar(nkrId, fotoRes.recordset.length > 0, fotoRes.recordset[0]?.Path),
      raporMetinleri,
      editLock,
    });
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

// ----------------------------------------------------------------
// PUT /api/numune-form/[id]
// Tüm kaydı günceller. Tüm yeni NKR kolonları dinamik kontrol edilir.
// ----------------------------------------------------------------
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return Response.json({ error: "Yetkisiz erişim" }, { status: 401 });

  const userId = (session.user as any)?.userId;
  const { id }  = await params;
  const nkrId   = parseInt(id);

  try {
    const body = await request.json();
    const { nkr, detay, hizmetler = [], formul = [], raporMetinleri = {} } = body;
    if (!groupMatchesWorkspace(request, nkr?.Grup)) return Response.json({ error: "Bu çalışma alanı için geçersiz numune grubu." }, { status: 400 });

    if (!nkr?.Evrak_No?.trim())   return Response.json({ error: "Evrak No zorunludur."   }, { status: 400 });
    if (!nkr?.RaporNo?.trim())    return Response.json({ error: "Rapor No zorunludur."   }, { status: 400 });
    if (!nkr?.Numune_Adi?.trim()) return Response.json({ error: "Numune Adı zorunludur." }, { status: 400 });

    const pool = await cosmoPool;
    const workspaceError = await checkNumuneWorkspace(pool, request, nkrId);
    if (workspaceError) return workspaceError;
    const editLock = await getNkrEditLock(pool, nkrId);
    if (editLock.locked) {
      return Response.json(
        {
          error: `Bu numune ${editLock.raporFormati || "rapor"} formatında ${editLock.durum || "onaylı"} olduğu için değiştirilemez. Değişiklik için raporu düzeltmeye açın veya revizyon yapın.`,
          editLock,
        },
        { status: 409 },
      );
    }

    const previousReference = (await pool.request()
      .input("id", nkrId)
      .query(`SELECT TOP 1 Evrak_No, RaporNo FROM NKR WHERE ID = @id`)).recordset?.[0];
    if (!previousReference) return Response.json({ error: "Kayıt bulunamadı" }, { status: 404 });

    const [
      hasRevno, hasKarar, hasDil, hasAciklama, hasTur,
      hasBarkod, hasTeklifNo, hasTalepNo, hasNuAdiEn,
      hasTesteMiktar, hasTesteMiktarBirim, hasUrunTipi, hasHedefGrup,
      ugdCol, doFormul, doLog,
    ] = await Promise.all([
      nkrHasColumn(pool, "Revno"),
      nkrHasColumn(pool, "Karar"),
      nkrHasColumn(pool, "Dil"),
      nkrHasColumn(pool, "Aciklama"),
      nkrHasColumn(pool, "Tur"),
      nkrHasColumn(pool, "Barkod"),
      nkrHasColumn(pool, "Teklif_No"),
      nkrHasColumn(pool, "Talep_No"),
      nkrHasColumn(pool, "Numune_Adi_En"),
      nkrHasColumn(pool, "TesteMiktar"),
      nkrHasColumn(pool, "TesteMiktarBirim"),
      nkrHasColumn(pool, "Urun_Tipi"),
      nkrHasColumn(pool, "Hedef_Grup"),
      nkrUgdTipFkColumn(pool),
      hasNkrFormulTable(pool),
      hasNkrLogTable(pool),
    ]);

    // ── 1. NKR UPDATE (dinamik SET listesi) ──────────────────────
    const upd = pool.request()
      .input("id",       nkrId)
      .input("Tarih",    nkr.Tarih     || null)
      .input("Evrak_No", nkr.Evrak_No.trim())
      .input("RaporNo",  nkr.RaporNo.trim())
      .input("Firma_ID", nkr.Firma_ID  ? parseInt(nkr.Firma_ID) : null)
      .input("Numune_Adi", nkr.Numune_Adi.trim())
      .input("Grup",     nkr.Grup      || null);

    const sets: string[] = [
      "Tarih = @Tarih",
      "Evrak_No = @Evrak_No",
      "RaporNo = @RaporNo",
      "Firma_ID = @Firma_ID",
      "Numune_Adi = @Numune_Adi",
      "Grup = @Grup",
    ];

    const addSet = (col: string, param: string, val: unknown) => {
      sets.push(`${col} = @${param}`); upd.input(param, val);
    };

    if (hasRevno)          addSet("Revno",            "Revno",            parseInt(nkr.Revno) || 0);
    if (hasKarar)          addSet("Karar",             "Karar",            nkr.Karar           || null);
    if (hasDil)            addSet("Dil",               "Dil",              nkr.Dil             || null);
    if (hasAciklama)       addSet("Aciklama",          "Aciklama",         nkr.Aciklama        || null);
    if (hasTur)            addSet("Tur",               "Tur",              nkr.Tur             || null);
    if (hasBarkod)         addSet("Barkod",            "Barkod",           nkr.Barkod          || null);
    if (hasTeklifNo)       addSet("Teklif_No",         "Teklif_No",        nkr.Teklif_No       || null);
    if (hasTalepNo)        addSet("Talep_No",          "Talep_No",         nkr.Talep_No        || null);
    if (hasNuAdiEn)        addSet("Numune_Adi_En",     "Numune_Adi_En",    nkr.Numune_Adi_En   || null);
    if (hasUrunTipi)       addSet("Urun_Tipi",         "Urun_Tipi",        nkr.Urun_Tipi       || null);
    if (hasHedefGrup)      addSet("Hedef_Grup",        "Hedef_Grup",       nkr.Hedef_Grup      || null);
    if (hasTesteMiktar)    addSet("TesteMiktar",       "TesteMiktar",      nkr.TesteMiktar      ? parseFloat(nkr.TesteMiktar)     : null);
    if (hasTesteMiktarBirim) addSet("TesteMiktarBirim","TesteMiktarBirim", nkr.TesteMiktarBirim || null);
    if (ugdCol)            addSet(ugdCol,              "UGDTip_ID",        nkr.UGDTip_ID        ? parseInt(nkr.UGDTip_ID)         : null);

    await upd.query(`UPDATE NKR SET ${sets.join(", ")} WHERE ID = @id`);

    // ── 2. NumuneDetay UPSERT ─────────────────────────────────────
    const exists = await pool.request().input("id", nkrId)
      .query("SELECT 1 AS x FROM NumuneDetay WHERE RaporID = @id");

    const detayReq = pool.request()
      .input("ProjeID",      detay?.ProjeID      ? parseInt(detay.ProjeID)          : null)
      .input("Miktar",       detay?.Miktar        ? parseFloat(detay.Miktar)         : null)
      .input("Birim",        detay?.Birim         || null)
      .input("SeriNo",       detay?.SeriNo        || null)
      .input("UretimTarihi", detay?.UretimTarihi  || null)
      .input("SKT",          detay?.SKT           || null);

    if (exists.recordset.length > 0) {
      detayReq.input("id", nkrId);
      await detayReq.query(`
        UPDATE NumuneDetay
        SET ProjeID=@ProjeID, Miktar=@Miktar, Birim=@Birim,
            SeriNo=@SeriNo, UretimTarihi=@UretimTarihi, SKT=@SKT
        WHERE RaporID=@id
      `);
    } else {
      detayReq.input("RaporID", nkrId);
      await detayReq.query(`
        INSERT INTO NumuneDetay (RaporID, ProjeID, Miktar, Birim, SeriNo, UretimTarihi, SKT)
        VALUES (@RaporID, @ProjeID, @Miktar, @Birim, @SeriNo, @UretimTarihi, @SKT)
      `);
    }

    // ── 3. NumuneX1 — mevcut analizleri koru, sadece yeni eklenenleri kabul bekleyene düşür ──
    const existingX1Res = await pool.request()
      .input("id", nkrId)
      .query("SELECT ID, AnalizID, x3ID FROM NumuneX1 WHERE RaporID = @id ORDER BY ID");

    const existingById = new Map<number, { ID: number; AnalizID: number; x3ID: number | null }>();
    const existingBySig = new Map<string, { ID: number; AnalizID: number; x3ID: number | null }[]>();
    for (const row of existingX1Res.recordset as Array<{ ID: number; AnalizID: number; x3ID: number | null }>) {
      existingById.set(Number(row.ID), row);
      const sig = `${Number(row.AnalizID)}__${row.x3ID == null ? "" : Number(row.x3ID)}`;
      const list = existingBySig.get(sig) || [];
      list.push(row);
      existingBySig.set(sig, list);
    }

    const usedExistingIds = new Set<number>();
    const resolveExistingId = (h: any): number | null => {
      const rawId = Number(h.ID ?? h.X1ID ?? h.x1ID ?? 0);
      if (rawId > 0 && existingById.has(rawId) && !usedExistingIds.has(rawId)) {
        usedExistingIds.add(rawId);
        return rawId;
      }

      const sig = `${Number(h.AnalizID)}__${h.x3ID == null ? "" : Number(h.x3ID)}`;
      const match = (existingBySig.get(sig) || []).find(item => !usedExistingIds.has(Number(item.ID)));
      if (match) {
        usedExistingIds.add(Number(match.ID));
        return Number(match.ID);
      }
      return null;
    };

    const preparedHizmetler: Array<{ row: any; existingId: number | null }> = hizmetler.map((h: any) => ({
      row: h,
      existingId: resolveExistingId(h),
    }));

    const keepIds = preparedHizmetler
      .map((item: { existingId: number | null }) => item.existingId)
      .filter((id: number | null): id is number => typeof id === "number" && id > 0);

    if (keepIds.length > 0) {
      await pool.request()
        .input("id", nkrId)
        .query(`DELETE FROM NumuneX1 WHERE RaporID = @id AND ID NOT IN (${keepIds.join(",")})`);
    } else {
      await pool.request().input("id", nkrId).query("DELETE FROM NumuneX1 WHERE RaporID = @id");
    }

    if (preparedHizmetler.length > 0) {
      // Opsiyonel kolon kontrolü
      const x1ColRes = await pool.request().query(`
        SELECT name FROM sys.columns
        WHERE object_id = OBJECT_ID('NumuneX1')
          AND name IN ('Sonuc', 'SonucEn', 'Degerlendirme', 'DegerlendirmeEn', 'Durum', 'HizmetDurum', 'OlcumBelirsizligi')
      `);
      const x1Cols = new Set<string>(x1ColRes.recordset.map((r: any) => r.name));

      // StokAnalizListesi'nden Limit/Birim (TR) + LimitEn/BirimEn/LOQ/LOQEn çek
      const stokColRes = await pool.request().query(`
        SELECT name FROM sys.columns
        WHERE object_id = OBJECT_ID('StokAnalizListesi')
          AND name IN ('OlcumBelirsizligi')
      `);
      const hasStokOlcumBelirsizligi = stokColRes.recordset.some((r: any) => r.name === "OlcumBelirsizligi");
      const olcumBelirsizligiStokSelect = hasStokOlcumBelirsizligi
        ? "ISNULL(OlcumBelirsizligi, '') AS OlcumBelirsizligi"
        : "'' AS OlcumBelirsizligi";

      const analizIds = [...new Set(preparedHizmetler.map(({ row }: any) => Number(row.AnalizID)).filter(Number.isFinite))];
      const stalRes = analizIds.length > 0
        ? await pool.request().query(`
            SELECT ID,
              ISNULL([Limit], '') AS LimitDeger, ISNULL(BirimText, '') AS Birim,
              ISNULL(LimitEn,    '') AS LimitEn,    ISNULL(BirimEn,  '') AS BirimEn,
              ISNULL(LOQ,        '') AS LOQ,         ISNULL(LOQEn,   '') AS LOQEn,
              ${olcumBelirsizligiStokSelect}
            FROM StokAnalizListesi WHERE ID IN (${analizIds.join(",")})
          `)
        : { recordset: [] as any[] };
      const stalMap = new Map<number, { LimitDeger: string; Birim: string; LimitEn: string; BirimEn: string; LOQ: string; LOQEn: string; OlcumBelirsizligi: string }>();
      for (const r of stalRes.recordset) {
        stalMap.set(r.ID, { LimitDeger: r.LimitDeger, Birim: r.Birim, LimitEn: r.LimitEn, BirimEn: r.BirimEn, LOQ: r.LOQ, LOQEn: r.LOQEn, OlcumBelirsizligi: r.OlcumBelirsizligi });
      }

      // NumuneX4'ten paket hizmetler için Limit/Birim (TR+EN) çek
      const paketHizmetler = preparedHizmetler.map(({ row }: any) => row).filter((h: any) => h.x3ID);
      const paketMap = new Map<string, { LimitDeger: string; LimitBirimi: string; LimitEn: string; BirimEn: string }>();
      if (paketHizmetler.length > 0) {
        const paketCond = paketHizmetler.map((h: any) =>
          `(x3ID=${Number(h.x3ID)} AND AltAnalizID=${Number(h.AnalizID)})`
        ).join(" OR ");
        const x4Res = await pool.request().query(`
          SELECT x3ID AS ListeID, AltAnalizID,
            ISNULL(LimitDeger,    '') AS LimitDeger,
            ISNULL(LimitBirimi,   '') AS LimitBirimi,
            ISNULL(LimitDegerEn,  '') AS LimitEn,
            ISNULL(LimitBirimiEn, '') AS BirimEn
          FROM NumuneX4 WHERE ${paketCond}
        `);
        for (const r of x4Res.recordset) {
          paketMap.set(`${r.ListeID}_${r.AltAnalizID}`, { LimitDeger: r.LimitDeger, LimitBirimi: r.LimitBirimi, LimitEn: r.LimitEn, BirimEn: r.BirimEn });
        }
      }

      for (const { row: h, existingId } of preparedHizmetler) {
        const stal = stalMap.get(Number(h.AnalizID)) ?? { LimitDeger: "", Birim: "", LimitEn: "", BirimEn: "", LOQ: "", LOQEn: "", OlcumBelirsizligi: "" };
        let limitEn: string;
        let birimEn: string;
        let dbLimitDeger: string;
        let dbBirim: string;
        if (h.x3ID) {
          const px = paketMap.get(`${h.x3ID}_${h.AnalizID}`) ?? { LimitDeger: "", LimitBirimi: "", LimitEn: "", BirimEn: "" };
          limitEn      = px.LimitEn;
          birimEn      = px.BirimEn;
          dbLimitDeger = px.LimitDeger;
          dbBirim      = px.LimitBirimi;
        } else {
          limitEn      = stal.LimitEn;
          birimEn      = stal.BirimEn;
          dbLimitDeger = stal.LimitDeger;
          dbBirim      = stal.Birim;
        }
        // Çoklu Giriş'ten gelen h.Limit/h.Birim undefined olabilir → DB değerine geri dön
        const limitVal = h.Limit  || dbLimitDeger || null;
        const birimVal = h.Birim  || dbBirim      || null;
        const loq   = h.LOQ   || stal.LOQ   || null;
        const loqEn = h.LOQEn || stal.LOQEn || null;
        const olcumBelirsizligi = h.OlcumBelirsizligi || stal.OlcumBelirsizligi || null;
        const auto  = computeSonucAuto(limitVal, loq);

        if (existingId) {
          const setsX1 = [
            "AnalizID = @AnalizID",
            "Termin = @Termin",
            "x3ID = @x3ID",
            "[Limit] = @Limit",
            "Birim = @Birim",
            "LimitEn = @LimitEn",
            "BirimEn = @BirimEn",
            "LOQ = @LOQ",
            "LOQEn = @LOQEn",
          ];
          if (x1Cols.has("OlcumBelirsizligi")) setsX1.push("OlcumBelirsizligi = @OlcumBelirsizligi");
          if (x1Cols.has("Durum")) setsX1.push("Durum = N'Aktif'");

          await pool.request()
            .input("X1ID", existingId)
            .input("RaporID", nkrId)
            .input("AnalizID", Number(h.AnalizID))
            .input("Termin", h.Termin || null)
            .input("x3ID", h.x3ID ?? null)
            .input("Limit", limitVal)
            .input("Birim", birimVal)
            .input("LimitEn", h.LimitEn || limitEn || null)
            .input("BirimEn", h.BirimEn || birimEn || null)
            .input("LOQ", loq)
            .input("LOQEn", loqEn)
            .input("OlcumBelirsizligi", olcumBelirsizligi)
            .query(`UPDATE NumuneX1 SET ${setsX1.join(", ")} WHERE ID = @X1ID AND RaporID = @RaporID`);
          continue;
        }

        const colsX1 = ["RaporID", "AnalizID", "Termin", "x3ID", "[Limit]", "Birim", "LimitEn", "BirimEn", "LOQ", "LOQEn"];
        const valsX1 = ["@RaporID", "@AnalizID", "@Termin", "@x3ID", "@Limit", "@Birim", "@LimitEn", "@BirimEn", "@LOQ", "@LOQEn"];
        const insX1 = pool.request()
          .input("RaporID", nkrId)
          .input("AnalizID", Number(h.AnalizID))
          .input("Termin", h.Termin || null)
          .input("x3ID", h.x3ID ?? null)
          .input("Limit", limitVal)
          .input("Birim", birimVal)
          .input("LimitEn", h.LimitEn || limitEn || null)
          .input("BirimEn", h.BirimEn || birimEn || null)
          .input("LOQ", loq)
          .input("LOQEn", loqEn)
          .input("OlcumBelirsizligi", olcumBelirsizligi);

        if (x1Cols.has("OlcumBelirsizligi")) {
          colsX1.push("OlcumBelirsizligi");
          valsX1.push("@OlcumBelirsizligi");
        }

        if (x1Cols.has("Sonuc")) {
          colsX1.push("Sonuc");
          valsX1.push("@Sonuc");
          insX1.input("Sonuc", auto.sonuc);
        }
        if (x1Cols.has("SonucEn")) {
          colsX1.push("SonucEn");
          valsX1.push("@SonucEn");
          insX1.input("SonucEn", auto.sonucEn);
        }
        if (x1Cols.has("Degerlendirme")) {
          colsX1.push("Degerlendirme");
          valsX1.push("@Degerlendirme");
          insX1.input("Degerlendirme", "Uygun");
        }
        if (x1Cols.has("DegerlendirmeEn")) {
          colsX1.push("DegerlendirmeEn");
          valsX1.push("@DegerlendirmeEn");
          insX1.input("DegerlendirmeEn", computeDegerlendirmeEn("Uygun"));
        }
        if (x1Cols.has("Durum")) {
          colsX1.push("Durum");
          valsX1.push("N'Aktif'");
        }
        if (x1Cols.has("HizmetDurum")) {
          colsX1.push("HizmetDurum");
          valsX1.push("N'YeniAnaliz'");
        }

        await insX1.query(`INSERT INTO NumuneX1 (${colsX1.join(", ")}) VALUES (${valsX1.join(", ")})`);
      }
    }

    // ── 3.5. Dış Rapor Kodları (UGAM/RR26/XXXX) — her format için tahsis et ──
    // Onay anına bırakmıyoruz; numune kayıt anında allocate edelim ki Numune Kabul
    // listesinde hemen görünsün. Helper idempotent — tekrar çalışırsa yeni satır eklemez.
    try {
      await ensureDisRaporKodlari(pool, nkrId);
    } catch (e) {
      console.error("[numune-form PUT] ensureDisRaporKodlari failed:", e);
      // Kayıt kaydedildi — DisKod allocation kritik değil, sessizce geç.
    }

    // ── 4. NKR_Formul — sil + yeniden ekle ───────────────────────
    if (doFormul) {
      await pool.request().input("id", nkrId).query("DELETE FROM NKR_Formul WHERE NKRID = @id");
      for (const f of formul) {
        await pool.request()
          .input("NKRID",      nkrId)
          .input("HammaddeID", f.HammaddeID || null)
          .input("INCIName",   f.INCIName   || null)
          .input("Miktar",     f.Miktar     ? parseFloat(f.Miktar) : null)
          .input("DaP",        f.DaP        ? parseFloat(f.DaP)    : null)
          .input("Noael",      f.Noael      ? parseFloat(f.Noael)  : null)
          .query("INSERT INTO NKR_Formul (NKRID, HammaddeID, INCIName, Miktar, DaP, Noael) VALUES (@NKRID, @HammaddeID, @INCIName, @Miktar, @DaP, @Noael)");
      }
    }

    await saveLabUgdrTexts(pool, nkrId, raporMetinleri || {});

    await syncNkrCommercialReferences(
      pool,
      nkrId,
      { evrakNo: previousReference.Evrak_No, raporNo: previousReference.RaporNo },
      { evrakNo: nkr.Evrak_No, raporNo: nkr.RaporNo },
    );

    // ── 5. NKR_Log ───────────────────────────────────────────────
    if (doLog) {
      // Detaylı açıklama oluştur
      let aciklama = `Rapor No: ${nkr.RaporNo} — Revizyon: ${nkr.Revno || 0}`;
      
      if (hizmetler.length > 0) {
        const hizmetSayisi = hizmetler.length;
        aciklama += `\n• ${hizmetSayisi} hizmet güncellendi`;
        
        // Paket hizmetleri varsa belirt
        const paketHizmetler = hizmetler.filter((h: any) => h.x3ID);
        if (paketHizmetler.length > 0) {
          aciklama += ` (${paketHizmetler.length} tanesi paketten)`;
        }
      }
      
      if (formul.length > 0) {
        aciklama += `\n• ${formul.length} formül maddesi güncellendi`;
      }
      
      await pool.request()
        .input("NKRID",       nkrId)
        .input("KullaniciID", userId ? parseInt(userId) : null)
        .input("Eylem",       "Güncellendi")
        .input("Aciklama",    aciklama)
        .query("INSERT INTO NKR_Log (NKRID, KullaniciID, Eylem, Aciklama, Tarih) VALUES (@NKRID, @KullaniciID, @Eylem, @Aciklama, CURRENT_TIMESTAMP)");
    }

    return Response.json({ message: "Güncellendi" });
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
