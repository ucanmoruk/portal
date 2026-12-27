import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  output: "standalone",
  serverExternalPackages: ["nodemailer", "imapflow", "mailparser", "mssql", "mysql2", "jszip", "docx", "pizzip", "docxtemplater", "mammoth", "pdf-parse", "pdfjs-dist"],
  outputFileTracingIncludes: {
    "/api/spektrotek/services/**": ["./node_modules/@sparticuz/chromium/bin/**/*", "./public/spektrotek-logo.png"],
    "/rapor-onay-print/**": [
      "./node_modules/pdf-parse/dist/**/*",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/standard_fonts/**/*",
      "./node_modules/pdfjs-dist/cmaps/**/*",
      "./node_modules/pdfjs-dist/wasm/**/*",
      "./node_modules/@napi-rs/canvas*/**/*",
    ],
    "/api/kys/pdf-worker": ["./node_modules/pdfjs-dist/build/pdf.mjs", "./node_modules/pdfjs-dist/build/pdf.worker.min.mjs"],
    "/api/kys/dokumanlar/[id]/pdf": ["./scripts/convert-word-to-pdf.ps1"],
    "/api/urunler/rapor-sablon": ["./node_modules/@sparticuz/chromium/bin/**/*"],
    "/api/eurolab/validations/[id]/pdf": ["./node_modules/@sparticuz/chromium/bin/**/*"],
    // Rapor Takip — imzalı PDF indirme ve toplu mail (her ikisi de Chromium ile
    // PDF render eder). Binary'nin serverless paketine dahil edilmesi şart.
    "/api/rapor-takip/**": ["./node_modules/@sparticuz/chromium/bin/**/*", "./app/fonts/TT_Interphases_Pro_Bold.otf"],
    "/api/rapor-takip/[nkrId]/imzali-pdf": ["./node_modules/@sparticuz/chromium/bin/**/*", "./app/fonts/TT_Interphases_Pro_Bold.otf"],
    "/api/rapor-takip/[nkrId]/yayinla": ["./node_modules/@sparticuz/chromium/bin/**/*", "./app/fonts/TT_Interphases_Pro_Bold.otf"],
    "/api/rapor-takip/mail-gonder": ["./node_modules/@sparticuz/chromium/bin/**/*", "./app/fonts/TT_Interphases_Pro_Bold.otf"],
    // DOCX şablonları — public/ dizininden okunduğunda serverless paketine
    // dahil edilmeleri gerekir, aksi halde production'da template bulunamaz.
    "/api/eurolab/rawdata/[id]/docx": ["./public/templates/**/*"],
    "/api/eurolab/validations/[id]/protocol-docx": ["./public/templates/**/*"],
    "/api/kys/dokumanlar/import": ["./node_modules/pdf-parse/dist/**/*", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
  },
};

export default nextConfig;
