import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { cosmoPool } from "@/lib/db";
import ProformaPrintDocument, {
  type ProformaHeader,
  type ProformaSatir,
} from "./ProformaPrintDocument";
import PrintToolbar from "../../teklif-print/[id]/PrintToolbar";
import { calculateTlEquivalent, fetchTcmbTodayRates, normalizeParaBirimi } from "@/lib/tcmbRates";
import { loadBankaBilgileri } from "@/lib/proformaBank";
import { quoteLanguage, quoteNumber } from "@/lib/quoteLocale";

export const metadata = { title: "Proforma Fatura" };

export default async function ProformaPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ print?: string; pdfMode?: string; lang?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const { id } = await params;
  const sp = searchParams ? await searchParams : {};
  const autoPrint = sp.print === "1";
  const pdfMode = sp.pdfMode === "1";
  const language = quoteLanguage(sp.lang);
  const idNum = Number(id);
  if (!Number.isFinite(idNum)) {
    return <div style={{ padding: 40, fontFamily: "system-ui" }}>Geçersiz proforma.</div>;
  }

  const pool = await cosmoPool;
  const headerRes = await pool.request()
    .input("id", idNum)
    .query(`
      SELECT p.*, FORMAT(p.Tarih, 'dd.MM.yyyy') AS TarihText,
             ISNULL(f.Ad, '') AS MusteriAd,
             ISNULL(f.Adres, '') AS MusteriAdres,
             ISNULL(f.Telefon, '') AS MusteriTelefon,
             ISNULL(f.Email, '') AS MusteriEmail,
             ISNULL(f.VergiDairesi, '') AS VergiDairesi,
             ISNULL(f.VergiNo, '') AS VergiNo,
             ISNULL(f.Yetkili, '') AS MusteriYetkili
      FROM ProformaBaslik p
      LEFT JOIN (SELECT ID, Firma_Adi AS Ad, Adres, Mail AS Email, Telefon, Vergi_Dairesi AS VergiDairesi, Vergi_No AS VergiNo, Yetkili FROM Firma) f ON f.ID = p.FirmaID
      WHERE p.ID = @id AND p.SilindiMi = 0
    `);

  if (!headerRes.recordset.length) {
    return <div style={{ padding: 40, fontFamily: "system-ui" }}>Proforma bulunamadı.</div>;
  }
  const h = headerRes.recordset[0];

  const satirRes = await pool.request()
    .input("id", idNum)
    .query(`
      SELECT k.HizmetAdi, s.AdEn AS HizmetAdiEn, k.Adet, k.BirimFiyat AS Fiyat, k.ParaBirimi, k.Iskonto
      FROM ProformaKalem k
      LEFT JOIN StokAnalizListesi s ON s.ID = k.HizmetID
      WHERE k.ProformaID = @id
      ORDER BY k.ID
    `);
  const satirlar = satirRes.recordset as ProformaSatir[];

  // ── Para birimi + TL karşılığı (TCMB döviz alış) ──
  const currencies = Array.from(new Set(satirlar.map((s) => normalizeParaBirimi(s.ParaBirimi || "TRY"))));
  const paraBirimi = currencies.length > 1 ? "ÇOKLU" : (currencies[0] || "TRY");
  let tlEquivalentNote: string | null = null;
  if (!["TRY", "TL", "₺", "ÇOKLU"].includes(paraBirimi)) {
    try {
      const rates = await fetchTcmbTodayRates();
      const rate = rates[paraBirimi]?.forexBuying;
      const tl = calculateTlEquivalent(h.GenelToplam, paraBirimi, rates);
      if (rate && tl != null) {
        const unit = language === "en" ? "TRY" : "TL";
        const label = language === "en" ? "CBRT buying rate" : "TCMB döviz alış";
        const rateText = rate.toLocaleString(language === "en" ? "en-GB" : "tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
        tlEquivalentNote = `${quoteNumber(tl, language)} ${unit} (${label}: 1 ${paraBirimi} = ${rateText} ${unit})`;
      }
    } catch (e) {
      console.warn("proforma print: TCMB kuru alınamadı:", e);
    }
  }

  const header: ProformaHeader = {
    ProformaNo: h.ProformaNo || null,
    Tarih: h.TarihText || "",
    Notlar: h.Notlar || null,
    KdvOran: h.KdvOran ?? 20,
    GenelIskonto: h.GenelIskonto ?? 0,
    MusteriAd: h.MusteriAd || "",
    MusteriAdres: h.MusteriAdres || "",
    MusteriTelefon: h.MusteriTelefon || "",
    MusteriEmail: h.MusteriEmail || "",
    VergiDairesi: h.VergiDairesi || "",
    VergiNo: h.VergiNo || "",
    MusteriYetkili: h.MusteriYetkili || "",
  };

  const sirketAdi = process.env.SIRKET_ADI || "UNIQUE ANALYSE";
  const sirketEmail = process.env.SIRKET_EMAIL || "info@uniqueanalyse.com";
  const bankaBilgileri = loadBankaBilgileri();

  return (
    <ProformaPrintDocument
      header={header}
      language={language}
      satirlar={satirlar}
      sirketAdi={sirketAdi}
      sirketEmail={sirketEmail}
      bankaBilgileri={bankaBilgileri}
      tlEquivalentNote={tlEquivalentNote}
      toolbar={!pdfMode ? (
        <div className="toolbar proforma-controls">
          <PrintToolbar
            pdfUrl={`/api/proforma-print/${encodeURIComponent(id)}/pdf?download=1&lang=${language}`}
            autoPrint={autoPrint}
          />
          <nav aria-label="Proforma dili">
            {(["tr", "en"] as const).map(lang => (
              <a key={lang} href={`?lang=${lang}`} aria-current={language === lang ? "page" : undefined}>
                {lang.toUpperCase()}
              </a>
            ))}
          </nav>
        </div>
      ) : undefined}
    />
  );
}
