import { JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { quoteNumber, quotePercent, quoteText, quoteVatRate, type QuoteLanguage } from "@/lib/quoteLocale";
import { issuerAddress, issuerName, type BankaBilgi } from "@/lib/proformaBank";
import { normalizeParaBirimi } from "@/lib/tcmbRates";

export type { BankaBilgi } from "@/lib/proformaBank";

// ─────────────────────────────────────────────────────────────────────────────
// ProformaPrintDocument — TAŞINABİLİR proforma fatura çıktısı (PDF/A4).
//
// Saf sunum: yalnızca (header + satirlar + sirketAdi/sirketEmail) verisinden
// türer; DB / session / env bağımlılığı YOKTUR. Müşteri portalına kopyalanıp
// kullanılabilir.
//
// Teklif bileşeninden (TeklifPrintDocument) bağımsız — proforma'ya özgü
// notlar, banka/IBAN bölümü, hizmet açıklaması "..." cümlesi vb. burada.
// ─────────────────────────────────────────────────────────────────────────────

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

export interface ProformaHeader {
  /** Proforma numarası (örn. PRF-2026-0001) */
  ProformaNo: string | null;
  /** dd.MM.yyyy formatında tarih (FORMAT ile hazırlanmış) */
  Tarih: string;
  /** İç not, çıktıda gösterilmez. */
  Notlar: string | null;
  KdvOran: number | string | null;
  GenelIskonto: number | string | null;
  MusteriAd: string;
  MusteriAdres: string;
  MusteriTelefon?: string;
  MusteriEmail: string;
  VergiDairesi?: string;
  VergiNo?: string;
  MusteriYetkili: string;
}

export interface ProformaSatir {
  HizmetAdi: string;
  HizmetAdiEn?: string | null;
  Adet: number | string | null;
  /** Birim fiyat (DB'de BirimFiyat) */
  Fiyat: number | string | null;
  ParaBirimi: string | null;
  Iskonto: number | string | null;
}

function serviceName(row: ProformaSatir, english: boolean) {
  const name = row.HizmetAdi?.trim();
  if (english) {
    if (row.HizmetAdiEn?.trim()) return row.HizmetAdiEn.trim();
    // Serbest metinle girilen, katalog bağlantısı olmayan hizmetler.
    if (name?.toLocaleLowerCase("tr-TR") === "claim ölçüm testi") return "Claim Substantiation Test";
  }
  return name || "—";
}

function numOrNull(n: unknown): number | null {
  if (n == null || String(n).trim() === "") return null;
  const num = Number.parseFloat(String(n));
  return Number.isFinite(num) ? num : null;
}

export default function ProformaPrintDocument({
  header: h,
  language = "tr",
  satirlar,
  sirketAdi = "UNIQUE ANALYSE",
  sirketEmail = "info@uniqueanalyse.com",
  bankaBilgileri = [],
  tlEquivalentNote,
  toolbar,
}: {
  header: ProformaHeader;
  language?: QuoteLanguage;
  satirlar: ProformaSatir[];
  sirketAdi?: string;
  sirketEmail?: string;
  /** Banka hesap bilgileri (TL/USD/EUR vb.). Boş bırakılırsa banka bloğu gizlenir. */
  bankaBilgileri?: BankaBilgi[];
  /** Yabancı para proformalarda "TL Karşılığı: …" satırı (consumer hesaplayıp verir) */
  tlEquivalentNote?: string | null;
  toolbar?: ReactNode;
}) {
  const proformaNo = h.ProformaNo || "—";
  const en = language === "en";
  const t = (label: string) => quoteText(language, label);
  const fmt = (amount: number) => quoteNumber(amount, language);
  const fmtPb = (currency: string) => {
    const code = normalizeParaBirimi(currency);
    return !en && code === "TRY" ? "TL" : code;
  };
  const banks = new Map<string, BankaBilgi[]>();
  for (const account of bankaBilgileri) {
    const { banka, swift, bankaAdresi, sube, hesapSahibi, hesapSahibiAdresi } = account;
    const key = JSON.stringify([banka, swift, bankaAdresi, sube, hesapSahibi, hesapSahibiAdresi]);
    const group = banks.get(key) ?? [];
    group.push(account);
    banks.set(key, group);
  }

  // ── Hesaplamalar ──
  const kdvOran = quoteVatRate(h.KdvOran);
  const genelIsk = Number.parseFloat(String(h.GenelIskonto ?? "")) || 0;
  let toplam = 0;
  for (const s of satirlar) {
    const adet = numOrNull(s.Adet) ?? 1;
    const fiyat = numOrNull(s.Fiyat) ?? 0;
    const iskonto = Number.parseFloat(String(s.Iskonto ?? "")) || 0;
    toplam += adet * fiyat * (1 - iskonto / 100);
  }
  const iskontoTutar = toplam * genelIsk / 100;
  const araToplam = toplam - iskontoTutar;
  const kdvTutar = araToplam * kdvOran / 100;
  const genelToplam = araToplam + kdvTutar;

  // Çoğunluk para birimi
  const pbCount: Record<string, number> = {};
  satirlar.forEach(s => { const p = normalizeParaBirimi(s.ParaBirimi); pbCount[p] = (pbCount[p] || 0) + 1; });
  const pb = Object.entries(pbCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "TRY";

  return (
    <>
      <style>{`
        @page { size: A4; margin: 0; }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        .prof-root {
          font-family: 'JetBrains Mono', 'Cascadia Mono', Consolas, 'Courier New', monospace;
          background: #f5f5f7;
          color: #1d1d1f;
          font-size: 10.5px;
          line-height: 1.5;
          min-height: 100vh;
          -webkit-font-feature-settings: "calt" 0, "liga" 0;
          font-feature-settings: "calt" 0, "liga" 0;
        }
        .prof-root .toolbar, .proforma-controls nav { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
        .proforma-controls { background: #1d1d1f; padding: 12px 20px; justify-content: space-between; }
        .proforma-controls button, .proforma-controls a {
          border: 1px solid #ffffff66; border-radius: 6px; padding: 7px 14px; color: white;
          font: 500 14px system-ui, sans-serif; background: transparent; text-decoration: none; cursor: pointer;
        }
        .proforma-controls .btn-pdf, .proforma-controls [aria-current] { background: #006acc; border-color: #006acc; }
        .proforma-controls [role="alert"] { background: white; padding: 4px; }
        .page {
          max-width: 210mm;
          min-height: 297mm;
          margin: 24px auto 64px;
          background: #fff;
          padding: 10mm 12mm 8mm 12mm;
          box-shadow: 0 4px 24px rgba(0,0,0,0.08);
          display: flex;
          flex-direction: column;
        }

        /* ───── Üst başlık ───────────────────────────────────────────── */
        .top { display: flex; justify-content: space-between; align-items: flex-start; }
        .logo-img { height: 45px; width: auto; object-fit: contain; }
        .title {
          font-size: 21px; font-weight: 900; color: #1d1d1f;
          letter-spacing: 0.5px; line-height: 1; padding-top: 15px;
        }

        /* ───── Meta info — 2 sütun ──────────────────────────────────── */
        .meta {
          margin-top: 6mm;
          display: grid; grid-template-columns: 1fr 1fr;
          gap: 2mm 12mm; font-size: 11px;
        }
        .meta-row { display: grid; grid-template-columns: 130px 1fr; gap: 8px; padding: 2px 0; }
        .meta-label { color: #1d1d1f; font-weight: 700; }
        .meta-value { color: #1d1d1f; text-align: left; }
        .meta-row.right .meta-value { text-align: right; }

        /* ───── Müşteri bilgileri ────────────────────────────────────── */
        .section-label { font-weight: 700; font-size: 11px; margin-top: 4mm; margin-bottom: 2mm; color: #1d1d1f; }
        .musteri-box { font-size: 11px; line-height: 1.6; color: #1d1d1f; }
        .musteri-box .firma { font-weight: 800; }
        .musteri-box .vergi { color: #6e6e73; font-size: 10px; margin-top: 1mm; }

        /* ───── Kalem tablosu ────────────────────────────────────────── */
        .items { width: 100%; border-collapse: collapse; margin-top: 4mm; font-size: 10.5px; }
        .items thead th {
          font-weight: 700; font-size: 11px; color: #1d1d1f;
          text-align: left; padding: 4px; border-bottom: 1.5px solid #444;
        }
        .items thead th.center { text-align: center; }
        .items thead th.right { text-align: right; }
        .items tbody td { padding: 6px 8px; border-bottom: 1px solid #eaeaea; vertical-align: top; }
        .items tbody td.center { text-align: center; }
        .items tbody td.right { text-align: right; font-variant-numeric: tabular-nums; }
        .items tbody td.no { color: #6e6e73; }

        /* ───── Toplam kutusu ────────────────────────────────────────── */
        .totals, .items tr, .bottom, .banka-block, .notlar { break-inside: avoid; }
        .totals {
          margin-top: 4mm; border: 2px solid #0071e3; padding: 6px 10px;
          display: flex; flex-direction: column; gap: 2px;
        }
        .totals-row { display: flex; justify-content: space-between; font-size: 11.5px; padding: 3px 4px; }
        .totals-label { color: #1d1d1f; }
        .totals-value { font-variant-numeric: tabular-nums; }
        .totals-row.grand {
          font-weight: 800; font-size: 12.5px;
          border-top: 1px solid #d6dee8; margin-top: 4px; padding-top: 8px;
        }

        /* ───── Banka bilgileri ──────────────────────────────────────── */
        .banka-block { margin-top: 4mm; font-size: 9.5px; }
        .banka-title { font-weight: 700; font-size: 11px; margin-bottom: 1.5mm; }
        .bank-details { border: 1px solid #cdd8e5; padding: 7px 10px; margin-bottom: 4px; }
        .bank-line { display: grid; grid-template-columns: 128px 1fr; gap: 7px; line-height: 1.6; overflow-wrap: anywhere; }
        .bank-line strong { color: #38465a; }
        .bank-accounts { margin-top: 5px; padding-top: 4px; border-top: 1px solid #d6dee8; }
        .bank-accounts .bank-line { font-weight: 700; font-size: 10.5px; }
        .bank-accounts strong { color: #005eb8; }
        .transfer-reference { margin-top: 4px; font-weight: 700; }

        /* ───── Notlar ───────────────────────────────────────────────── */
        .notlar { margin-top: 5mm; margin-left: 2mm; font-size: 8.5px; color: #1d1d1f; line-height: 1.55; }
        .notlar-title { font-weight: 700; font-size: 10px; margin-bottom: 1mm; }
        .notlar p { margin-bottom: 1mm; }

        /* ───── Alt kısım — hazırlayan + logo ────────────────────────── */
        .bottom { margin-top: auto; padding-top: 3mm; display: flex; justify-content: flex-start; align-items: flex-end; }
        .prep { text-align: center; }
        .prep-title { font-weight: 700; font-size: 11px; margin-bottom: 3mm; }
        .e-imza {
          display: inline-flex; align-items: center; gap: 4px;
          background: #ecfeff; color: #0071e3; border: 1px solid #99f6e4;
          padding: 2px 8px; border-radius: 999px; font-size: 10px; font-weight: 600; margin-bottom: 2mm;
        }

        /* ───── Sayfa altı sabit metin ───────────────────────────────── */
        .footer { display: flex; justify-content: space-between; align-items: flex-end; font-size: 8.5px; color: #6e6e73; }

        @media print {
          body { background: #fff; }
          .prof-root .toolbar { display: none !important; }
          .page-number { visibility: hidden; }
          .page {
            width: 210mm; max-width: 210mm; min-height: 297mm;
            margin: 0 auto; box-shadow: none;
            padding: 10mm 12mm 6mm 12mm;
          }
        }
      `}</style>

      <div lang={language} className={`prof-root ${jetBrainsMono.className}`}>
        {toolbar}

        <div className="page">
          {/* ───── Üst başlık ───── */}
          <div className="top">
            <div>
              <img src="/unique-logo.png" alt={sirketAdi} className="logo-img" />
            </div>
            <div className="title">{en ? "PROFORMA INVOICE" : "PROFORMA FATURA"}</div>
          </div>

          {/* ───── Meta info ───── */}
          <div className="meta">
            <div>
              <div className="meta-row">
                <span className="meta-label">{en ? "Proforma No." : "Proforma No:"}</span>
                <span className="meta-value">{proformaNo}</span>
              </div>
            </div>
            <div>
              <div className="meta-row right">
                <span className="meta-label"></span>
                <span className="meta-value">{h.Tarih || "—"}</span>
              </div>
            </div>
          </div>

          {/* ───── Müşteri ───── */}
          <div className="section-label">{en ? "Bill to" : "Sayın,"}</div>
          <div className="musteri-box">
            {h.MusteriAd && <div className="firma">{h.MusteriAd}</div>}
            {h.MusteriAdres && <div style={{ color: "#6e6e73" }}>{h.MusteriAdres}</div>}
            {h.MusteriYetkili && <div>{h.MusteriYetkili}</div>}
            {h.MusteriEmail && <div>{h.MusteriEmail}</div>}
            {(h.VergiDairesi || h.VergiNo) && (
              <div className="vergi">
                {h.VergiDairesi && <span>{en ? "Tax office:" : "V.D.:"} {h.VergiDairesi}</span>}
                {h.VergiDairesi && h.VergiNo && <span> · </span>}
                {h.VergiNo && <span>{en ? "Tax ID:" : "V.No:"} {h.VergiNo}</span>}
              </div>
            )}
          </div>
          <br />
          <div>{en ? "This proforma invoice covers the services listed below." : "Aşağıda detayları belirtilen hizmetler için proforma faturamızdır."}</div>

          {/* ───── Kalem tablosu ───── */}
          <table className="items">
            <thead>
              <tr>
                <th className="center" style={{ width: 36 }}>No</th>
                <th>{en ? "Service / Description" : "Hizmet / Açıklama"}</th>
                <th className="center" style={{ width: 60 }}>{t("Adet")}</th>
                <th className="right" style={{ width: 120 }}>{t("Birim Fiyat")}</th>
                <th className="right" style={{ width: 130 }}>{en ? "Total" : "Toplam"}</th>
              </tr>
            </thead>
            <tbody>
              {satirlar.map((s, i) => {
                const adet = numOrNull(s.Adet) ?? 1;
                const fiyat = numOrNull(s.Fiyat);
                const iskonto = Number.parseFloat(String(s.Iskonto ?? "")) || 0;
                const net = fiyat == null ? null : adet * fiyat * (1 - iskonto / 100);
                return (
                  <tr key={i}>
                    <td className="center no">{i + 1}.</td>
                    <td>
                      <div>{serviceName(s, en)}</div>
                    </td>
                    <td className="center">{adet.toLocaleString(en ? "en-GB" : "tr-TR", { maximumFractionDigits: 6 })}</td>
                    <td className="right">
                      {fiyat != null
                        ? <>{fmt(fiyat)} {fmtPb(s.ParaBirimi || pb)}{iskonto > 0 ? ` (-${quotePercent(iskonto, language)})` : ""}</>
                        : "—"}
                    </td>
                    <td className="right">
                      {net != null ? <>{fmt(net)} {fmtPb(s.ParaBirimi || pb)}</> : "—"}
                    </td>
                  </tr>
                );
              })}
              {satirlar.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", color: "#6e6e73", padding: "20px" }}>
                    {en ? "No items added." : "Henüz kalem eklenmedi."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {/* ───── Toplamlar ───── */}
          <div className="totals">
            <div className="totals-row">
              <span className="totals-label">{t("Toplam:")}</span>
              <span className="totals-value">{fmt(toplam)} {fmtPb(pb)}</span>
            </div>
            {genelIsk > 0 && (
              <>
                <div className="totals-row">
                  <span className="totals-label">{t("İskonto")} ({quotePercent(genelIsk, language)}):</span>
                  <span className="totals-value">−{fmt(iskontoTutar)} {fmtPb(pb)}</span>
                </div>
                <div className="totals-row">
                  <span className="totals-label">{t("Ara Toplam:")}</span>
                  <span className="totals-value">{fmt(araToplam)} {fmtPb(pb)}</span>
                </div>
              </>
            )}
            <div className="totals-row">
              <span className="totals-label">{t("KDV")} ({quotePercent(kdvOran, language)}):</span>
              <span className="totals-value">{fmt(kdvTutar)} {fmtPb(pb)}</span>
            </div>
            <div className="totals-row grand">
              <span className="totals-label">{en ? "Amount Due:" : "Ödenecek Tutar:"}</span>
              <span className="totals-value">{fmt(genelToplam)} {fmtPb(pb)}</span>
            </div>
            {tlEquivalentNote && (
              <div className="totals-row" style={{ borderTop: "1px solid #d6dee8", marginTop: 4, paddingTop: 7, fontSize: "10px", color: "#4b5563" }}>
                <span className="totals-label">{t("TL Karşılığı:")}</span>
                <span className="totals-value">{tlEquivalentNote}</span>
              </div>
            )}
          </div>

          <div className="notlar">
            <div className="notlar-title">{t("Notlar:")}</div>
            {en ? (
              <>
                <p>This proforma invoice is for information only. We issue the final invoice after payment.</p>
                <p>This proforma is valid for <strong>7 days</strong>. If you have not paid by then, please request a new proforma.</p>
                <p>For foreign currency invoices, we calculate the TRY equivalent using the Central Bank of the Republic of Türkiye’s buying rate on the payment date.</p>
                <p>We start testing once payment is confirmed and send the report after receiving full payment.</p>
              </>
            ) : (
              <>
                <p>Bu proforma fatura yalnızca bilgilendirme amaçlıdır. Resmî fatura ödeme sonrası düzenlenir.</p>
                <p>Geçerlilik süresi <strong>7 gündür</strong>. Bu süre içinde ödeme yapılmazsa proforma yenilenmelidir.</p>
                <p>Yabancı para cinsinden proformalarda ödeme günü TCMB döviz alış kuru üzerinden TL karşılığı dikkate alınır.</p>
                <p>Analiz hizmetleri ödeme onayından sonra başlatılır. Rapor, ödemenin tamamlanmasının ardından müşteriye iletilir.</p>
              </>
            )}
          </div>

          {banks.size > 0 && (
            <section className="banka-block">
              <h2 className="banka-title">{en ? "Bank Transfer Details" : "Banka ve Ödeme Bilgileri"}</h2>
              {Array.from(banks, ([key, accounts]) => {
                const bank = accounts[0];
                return (
                  <div key={key} className="bank-details">
                    {bank.hesapSahibi && <div className="bank-line"><strong>{en ? "Beneficiary" : "Hesap sahibi"}</strong><span>{bank.hesapSahibi}</span></div>}
                    {bank.hesapSahibiAdresi && <div className="bank-line"><strong>{en ? "Beneficiary address" : "Alıcı adresi"}</strong><span>{bank.hesapSahibiAdresi}</span></div>}
                    <div className="bank-line"><strong>{en ? "Bank" : "Banka"}</strong><span>{bank.banka}</span></div>
                    {bank.bankaAdresi && <div className="bank-line"><strong>{en ? "Bank address" : "Banka adresi"}</strong><span>{bank.bankaAdresi}</span></div>}
                    {bank.sube && <div className="bank-line"><strong>{en ? "Branch" : "Şube"}</strong><span>{bank.sube}</span></div>}
                    {bank.swift && <div className="bank-line"><strong>SWIFT / BIC</strong><b>{bank.swift}</b></div>}
                    <div className="bank-accounts">
                      {accounts.map(account => (
                        <div key={account.iban} className="bank-line">
                          <strong>{account.paraBirimi} IBAN</strong><span>{account.iban}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
              {h.ProformaNo && (
                <div className="transfer-reference">
                  {en ? "Payment reference" : "Ödeme açıklaması"} · {proformaNo}
                </div>
              )}
            </section>
          )}

          {/* ───── Hazırlayan + corner logo ───── */}
          <div className="bottom">
            <div className="prep">
              <div style={{ fontWeight: 600, fontSize: 11, marginTop: 2, textAlign: "left" }}>{issuerName}</div>
              <p>{issuerAddress}</p>
            </div>
            <div className="prep" style={{ marginLeft: "auto", textAlign: "right", marginBottom: "4px" }}>
              <div><img src="/unique-seal.png" alt={sirketAdi} style={{ height: "90px" }} /></div>
            </div>
          </div>

          {/* ───── Footer ───── */}
          <div className="footer" style={{ marginTop: "10px" }}>
            <span>{sirketEmail}</span>
            <span className="page-number">{t("Sayfa:")} 1 / 1</span>
          </div>
        </div>
      </div>
    </>
  );
}
