export function ugdReportDurations(form: Record<string, unknown>, language: string) {
  const english = language !== "tr";
  const duration = (field: string) => {
    // These are shared numeric product values; translated text must not override them.
    const value = String(form[field] ?? "").trim();
    return /^\d+$/.test(value) && Number(value) > 0
      ? `${value} ${english ? "months" : "ay"}`
      : english ? "not specified" : "belirtilmedi";
  };
  const shelf = duration("StabiliteRafOmruAy"), pao = duration("StabiliteAcilisAy");
  return { shelf, pao, declaration: english
    ? `The declared shelf life is ${shelf}. The declared period after opening (PAO) is ${pao}.`
    : `Beyan edilen raf ömrü: ${shelf}. Açıldıktan sonra kullanım süresi (PAO): ${pao}.` };
}
