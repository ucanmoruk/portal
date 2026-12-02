export const KYS_REQUEST_STATUSES = ["Onay Bekliyor", "Onaylandı", "İşleme Alındı", "Kısmi Kabul", "Tamamlandı", "İptal", "Silindi"] as const;

/** The multi-select is explicit: an empty selection must return no records. */
export function kysRequestStatusFilter(durum: string, selected?: string[]) {
  if (selected === undefined) return { where: durum ? "WHERE t.Durum = @durum" : "WHERE t.Durum <> 'Silindi'", values: [] as string[] };
  const values = [...new Set(selected)].filter(value => KYS_REQUEST_STATUSES.some(status => status === value));
  return { where: values.length ? `WHERE t.Durum IN (${values.map((_, i) => `@durum${i}`).join(",")})` : "WHERE 1 = 0", values };
}
