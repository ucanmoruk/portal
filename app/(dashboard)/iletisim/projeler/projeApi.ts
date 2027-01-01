export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "İşlem tamamlanamadı.");

/** Projeler API isteği; hata yanıtını Error olarak fırlatır. */
export async function projeApi<T>(path: string, init: { method?: string; json?: unknown; body?: FormData; signal?: AbortSignal } = {}): Promise<T> {
  const { json, ...rest } = init;
  const response = await fetch(`/api/projeler${path}`, {
    ...rest,
    ...(json === undefined ? {} : { body: JSON.stringify(json), headers: { "Content-Type": "application/json" } }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "İşlem tamamlanamadı.");
  return data as T;
}
