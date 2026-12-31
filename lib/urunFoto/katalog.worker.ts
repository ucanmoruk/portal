import { beyazZemineAl } from "./katalog";

type Isci = { onmessage: ((olay: MessageEvent<{ rgba: Uint8ClampedArray; w: number; h: number }>) => void) | null; postMessage(veri: unknown, aktar?: Transferable[]): void };
const isci = self as unknown as Isci;

isci.onmessage = ({ data: { rgba, w, h } }) => {
  const sonuc = beyazZemineAl(rgba, w, h);
  isci.postMessage(sonuc, sonuc ? [sonuc.rgba.buffer] : []);
};
