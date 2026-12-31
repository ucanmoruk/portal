"use client";

import { useEffect, useRef, useState } from "react";

export default function PrintToolbar({ pdfUrl, autoPrint = false }: { pdfUrl: string; autoPrint?: boolean }) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);

  async function downloadPdf() {
    if (busy.current) return;
    busy.current = true;
    setDownloading(true);
    setError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 90000);
    try {
      const response = await fetch(pdfUrl, { signal: controller.signal, cache: "no-store" });
      if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf")) {
        const details = await response.json().catch(() => null);
        throw new Error(response.status === 401
          ? "Oturumunuz sona ermiş. Yeniden giriş yapıp deneyin."
          : details?.error || "Sunucu PDF oluşturamadı. Yazdır seçeneğiyle PDF olarak kaydedebilirsiniz.");
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error("Sunucu boş PDF gönderdi. Lütfen yeniden deneyin.");
      const disposition = response.headers.get("content-disposition") || "";
      const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      const plainName = disposition.match(/filename="([^"]+)"/i)?.[1];
      const filename = encodedName ? decodeURIComponent(encodedName) : plainName || "Teklif.pdf";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (cause) {
      setError(controller.signal.aborted
        ? "PDF hazırlanması zaman aşımına uğradı. Yazdır seçeneğiyle PDF olarak kaydedebilirsiniz."
        : cause instanceof Error ? cause.message : "PDF indirilemedi. Lütfen yeniden deneyin.");
    } finally {
      window.clearTimeout(timeout);
      busy.current = false;
      setDownloading(false);
    }
  }

  useEffect(() => {
    if (!autoPrint) return;
    const timer = window.setTimeout(() => window.print(), 450);
    return () => window.clearTimeout(timer);
  }, [autoPrint, pdfUrl]);

  return (
    <div className="toolbar">
      <button className="btn-pdf" type="button" disabled={downloading} onClick={() => void downloadPdf()} aria-busy={downloading}>
        {downloading ? "PDF hazırlanıyor…" : "PDF indir"}
      </button>
      <button className="btn-print" onClick={() => window.print()}>
        Yazdır
      </button>
      <button className="btn-close" onClick={() => window.close()}>
        Kapat
      </button>
      {error && <span role="alert" style={{ color: "#b42318", maxWidth: "65ch", whiteSpace: "normal" }}>{error}</span>}
    </div>
  );
}
