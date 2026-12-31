export const katalogIscisi = () => new Worker(new URL("./katalog.worker.ts", import.meta.url), { type: "module" });
