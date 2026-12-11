import { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getRaporEk } from "@/lib/raporEk";
import { isDigerFormat } from "@/lib/formatUtil";

// Ek sayfaları, raporun kendi logo/üst bilgi ve doküman alt bilgisini taşır.
// Dosya adı belgeye yazılmaz. Birleştirme dijital imzadan önce yapılır.
export async function mergeEkPdf(baseBuf: Buffer, ekBuf: Buffer, english = false): Promise<Buffer> {
  const base = await PDFDocument.load(baseBuf);
  const frame = await PDFDocument.load(baseBuf);
  const ek = await PDFDocument.load(ekBuf);
  if (!base.getPageCount() || !ek.getPageCount()) throw new Error("Rapor veya ek PDF boş.");
  const font = await base.embedFont(StandardFonts.Helvetica);
  base.registerFontkit(fontkit);
  // GenelReport .sag-alt: TT Interphases Pro Bold, 10 CSS px (7.5 pt),
  // #555, right aligned inside the page's 8 mm footer inset.
  const pageNumberFont = await base.embedFont(
    readFileSync(path.join(process.cwd(), "app/fonts/TT_Interphases_Pro_Bold.otf")),
    { subset: false },
  );
  const first = frame.getPage(0);
  const { width, height } = first.getSize();
  const headerBottom = height - 190;
  const footerTop = 55;
  const header = await base.embedPage(first, { left: 0, bottom: headerBottom, right: width, top: height });
  const footer = await base.embedPage(first, { left: 0, bottom: 0, right: width, top: footerTop });
  const total = base.getPageCount() + ek.getPageCount();
  const numberPage = (page: ReturnType<typeof base.getPage>, index: number) => {
    const w = page.getWidth();
    page.drawRectangle({ x: w - 150, y: 23, width: 130, height: 12, color: rgb(1, 1, 1) });
    const label = `${english ? "Page" : "Sayfa"}: ${index} / ${total}`;
    page.drawText(label, {
      x: w - (8 * 72 / 25.4) - pageNumberFont.widthOfTextAtSize(label, 7.5),
      y: 28.17, size: 7.5, font: pageNumberFont, color: rgb(1 / 3, 1 / 3, 1 / 3),
    });
  };
  base.getPages().forEach((page, index) => numberPage(page, index + 1));
  for (const source of ek.getPages()) {
    source.pushOperators(pushGraphicsState(), popGraphicsState());
    const embedded = await base.embedPage(source);
    const page = base.addPage([width, height]);
    page.drawPage(header, { x: 0, y: headerBottom, width, height: height - headerBottom });
    page.drawPage(footer, { x: 0, y: 0, width, height: footerTop });
    page.drawText(english ? "Annex-1" : "Ek-1", { x: 23, y: headerBottom - 18, size: 11, font });
    const contentBottom = footerTop + 18;
    const contentHeight = headerBottom - 35 - contentBottom;
    const scale = Math.min((width - 80) / embedded.width, contentHeight / embedded.height);
    page.drawPage(embedded, {
      x: (width - embedded.width * scale) / 2,
      y: contentBottom + (contentHeight - embedded.height * scale) / 2,
      width: embedded.width * scale, height: embedded.height * scale,
    });
    numberPage(page, base.getPageCount());
  }
  return Buffer.from(await base.save());
}

// Tüm rapor formatlarında: kayıtlı Ek-1 PDF varsa indir ve base PDF'e ekle.
// Ek yoksa base'i olduğu gibi döndürür. İmzalamadan HEMEN ÖNCE çağrılmalı.
export async function maybeMergeEk(
  pool: any,
  baseBuf: Buffer,
  nkrId: number,
  format: string,
): Promise<Buffer> {
  // Diğer/Diğer EN already render complete raster annex pages in the report
  // template, shared by browser preview and every PDF generation entry point.
  if (isDigerFormat(format)) return baseBuf;
  const ek = await getRaporEk(pool, nkrId, format);
  if (!ek?.ekUrl) return baseBuf;

  let ekBuf: Buffer;
  try {
    const resp = await fetch(ek.ekUrl, {
      redirect: "follow",
      headers: { "User-Agent": "UniquePortalMerge/1.0", Accept: "application/pdf,*/*" },
    });
    if (!resp.ok) throw new Error(`Ek-1 indirilemedi (HTTP ${resp.status})`);
    ekBuf = Buffer.from(await resp.arrayBuffer());
    if (ekBuf.length < 5 || ekBuf.subarray(0, 5).toString("latin1") !== "%PDF-") {
      throw new Error("Ek-1 geçerli bir PDF değil.");
    }
  } catch (e) {
    // Ek indirilemezse raporu Ek'siz üretmeyelim — hata fırlat ki kullanıcı görsün.
    throw new Error(`Ek-1 PDF birleştirilemedi: ${e instanceof Error ? e.message : "bilinmeyen hata"}`);
  }

  return mergeEkPdf(baseBuf, ekBuf, format.trim().toLowerCase().endsWith("en"));
}
