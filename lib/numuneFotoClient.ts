import { workspaceFetch } from "@/lib/numuneWorkspaceClient";

export const NUMUNE_FOTO_MAX = 5;
/** Sunucuda kayıtlı (sira+url) ya da henüz yüklenmemiş (file+preview) ürün fotoğrafı. */
export type FotoItem = { key: string; sira?: number; url?: string; file?: File; preview?: string };
export type FotoState = { items: FotoItem[]; removed: number[] };
export const emptyFotoState = (): FotoState => ({ items: [], removed: [] });

let counter = 0;
export const newFotoKey = () => `f${Date.now().toString(36)}${(counter++).toString(36)}`;

export function fotoItemsFromApi(list: { sira: number; url: string }[] | undefined | null): FotoItem[] {
  return (list || []).map(f => ({ key: `s${f.sira}`, sira: f.sira, url: f.url }));
}
export function addFotoFiles(state: FotoState, files: { file: File; preview: string }[]): { state: FotoState; truncated: boolean } {
  const room = Math.max(0, NUMUNE_FOTO_MAX - state.items.length);
  const added = files.slice(0, room).map(f => ({ key: newFotoKey(), file: f.file, preview: f.preview }));
  return { state: { ...state, items: [...state.items, ...added] }, truncated: files.length > room };
}
export function removeFoto(state: FotoState, key: string): FotoState {
  const item = state.items.find(i => i.key === key);
  if (!item) return state;
  if (item.preview?.startsWith("blob:")) URL.revokeObjectURL(item.preview);
  return { items: state.items.filter(i => i.key !== key), removed: item.sira ? [...state.removed, item.sira] : state.removed };
}

/** Silinenleri kaldırır, yeni dosyaları boş sıralara (1–5) yükler. Hata durumunda atar. */
export async function syncFotolar(nkrId: number, state: FotoState): Promise<FotoState> {
  for (const sira of state.removed) {
    const res = await workspaceFetch(`/api/numune-form/${nkrId}/foto/${sira}`, { method: "DELETE" });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Fotoğraf silinemedi");
  }
  const used = new Set(state.items.filter(i => i.sira).map(i => i.sira!));
  const items: FotoItem[] = [];
  for (const item of state.items) {
    if (!item.file) { items.push(item); continue; }
    let sira = 1;
    while (used.has(sira) && sira <= NUMUNE_FOTO_MAX) sira++;
    if (sira > NUMUNE_FOTO_MAX) throw new Error(`En fazla ${NUMUNE_FOTO_MAX} fotoğraf eklenebilir.`);
    const fd = new FormData();
    fd.set("file", item.file);
    fd.set("sira", String(sira));
    const res = await workspaceFetch(`/api/numune-form/${nkrId}/foto`, { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Foto yüklenemedi");
    used.add(sira);
    if (item.preview?.startsWith("blob:")) URL.revokeObjectURL(item.preview);
    items.push({ key: `s${sira}`, sira, url: `${data.path || ""}` });
  }
  return { items, removed: [] };
}
