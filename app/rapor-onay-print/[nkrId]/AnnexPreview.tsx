import { isEnglishFormat } from "./formats/reportLocale";

export default function AnnexPreview({ nkrId, format, version }: { nkrId: number; format: string; version: string }) {
  const label = isEnglishFormat(format) ? "Annex-1" : "Ek-1";
  return (
    <section className="annex-screen-preview" style={{ maxWidth: 1100, margin: "20px auto", padding: 16, background: "#fff", color: "#1d1d1f" }}>
      <style>{"@media print { .annex-screen-preview { display: none !important; } }"}</style>
      <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>{label}</h2>
      <iframe key={version} title={`${label} PDF`} src={`/api/rapor-takip/${nkrId}/ek-yukle?format=${encodeURIComponent(format)}&preview=1&v=${encodeURIComponent(version)}`}
        style={{ display: "block", width: "100%", height: "85vh", border: "1px solid #ddd" }} />
    </section>
  );
}
