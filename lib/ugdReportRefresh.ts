function tableKind(table: string): string | null {
  const headings = [...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)]
    .map(match => match[1].replace(/<[^>]*>/g, "").replace(/&[^;]+;/g, " ").replace(/\s+/g, " ").trim());
  const first = headings[0] || "";
  if (/^(Ek No|Annex No)$/i.test(first)) return "regulations";
  if (/^(Tedarikçi \/ Dağıtıcı Firma|Supplier \/ Distributor Company|Company)$/i.test(first)
    && headings.some(label => /^(Adresi?|Address)$/i.test(label))
    && headings.some(label => /^(Telefon|Phone)$/i.test(label))) return "supplier";
  if (/^(Bileşen|COMPONENT)$/i.test(first) && headings.includes("SED")) return "formula";
  if (/^INCI Name$/i.test(first) && headings.some(label => /EINECS\/ELICS/i.test(label))) return "allergens";
  if (/^INCI Name$/i.test(first) && headings.some(label => /koruyucular|preservatives|Max Concentration in Final Product/i.test(label))) return "preservatives";
  if (headings.some(label => /Proof of Qualification of the Safety Assessor/i.test(label))) return "assessor";
  return null;
}

/** Refresh derived data in existing editor HTML while preserving narrative edits. */
export function refreshUgdReportHtml(editedHtml: string, generatedHtml: string, cpsr: boolean, options = { formula: true, durations: true }): string {
  if (!editedHtml) return generatedHtml;
  const fresh = new Map<string, string>();
  for (const match of generatedHtml.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)) {
    const kind = tableKind(match[0]);
    if (kind && (kind !== "assessor" || cpsr)) fresh.set(kind, match[0]);
  }
  const companyPattern = /<div\b[^>]*class=["'][^"']*\bcompany\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi;
  const company = generatedHtml.match(companyPattern)?.[0];
  const refreshed = company && options.formula ? editedHtml.replace(companyPattern, () => company) : editedHtml;
  let result = refreshed.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, table => {
    const kind = tableKind(table);
    return kind && options.formula ? fresh.get(kind) || table : table;
  });
  if (options.formula) {
    const profiles = /<section\b[^>]*class="ingredient-profile"[^>]*>[\s\S]*?<\/section>/gi;
    const oldProfiles = [...result.matchAll(profiles)];
    if (oldProfiles.length) {
      const first = oldProfiles[0], last = oldProfiles[oldProfiles.length - 1];
      result = result.slice(0, first.index) + (generatedHtml.match(profiles) || []).join("") + result.slice(last.index! + last[0].length);
    }
  }
  if (options.durations) {
    for (const key of ["pao", "stability-reasoning"]) {
      const current = generatedHtml.match(new RegExp(`<p\\b[^>]*data-ugd-derived="${key}"[^>]*>[\\s\\S]*?<\\/p>`, "i"))?.[0];
      if (!current) continue;
      const marked = new RegExp(`<p\\b[^>]*data-ugd-derived="${key}"[^>]*>[\\s\\S]*?<\\/p>`, "gi");
      if (marked.test(result)) result = result.replace(marked, () => current);
      else {
        const legacy = key === "pao"
          ? /<p\b[^>]*>\s*(?:PAO \(|The PAO \()[\s\S]*?(?:<\/p>|(?=\s*<h3))/gi
          : /<p\b[^>]*>\s*(?:Her bir hammadde için nihai ürün özellikleri|Final product spesifications)[\s\S]*?<\/p>/gi;
        result = result.replace(legacy, () => current);
      }
    }
  }
  return result;
}
