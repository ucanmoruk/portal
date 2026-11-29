"use client";
import { useRef, useState } from "react";
import { addFotoFiles, NUMUNE_FOTO_MAX, removeFoto, type FotoState } from "@/lib/numuneFotoClient";

type Props = { state: FotoState; onChange: (state: FotoState) => void; onCamera?: () => void; disabled?: boolean; compact?: boolean; inputId?: string };

const btn: React.CSSProperties = { padding: "6px 12px", border: "1px solid var(--color-border)", borderRadius: 8, background: "var(--color-surface)", color: "var(--color-text-primary)", cursor: "pointer", fontSize: "0.8rem", fontFamily: "inherit" };

/** En fazla 5 ürün fotoğrafı: dosyadan çoklu seçim, kameradan çekim (üst bileşen sağlar) ve tek tek kaldırma. */
export default function NumuneFotoGrid({ state, onChange, onCamera, disabled, compact, inputId }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");
  const full = state.items.length >= NUMUNE_FOTO_MAX;
  const size = compact ? 60 : 84;
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter(f => f.type.startsWith("image/"));
    e.target.value = "";
    if (!files.length) return;
    const result = addFotoFiles(state, files.map(file => ({ file, preview: URL.createObjectURL(file) })));
    setNote(result.truncated ? `En fazla ${NUMUNE_FOTO_MAX} fotoğraf eklenebilir; fazlası alınmadı.` : "");
    onChange(result.state);
  };
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input id={inputId} ref={ref} type="file" accept="image/*" multiple style={{ display: "none" }} onChange={pick} />
        <button type="button" style={{ ...btn, opacity: disabled || full ? 0.5 : 1 }} disabled={disabled || full} onClick={() => ref.current?.click()}>Dosyadan seç</button>
        {onCamera && <button type="button" style={{ ...btn, opacity: disabled || full ? 0.5 : 1 }} disabled={disabled || full} onClick={onCamera}>Kameradan çek</button>}
        <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>{state.items.length}/{NUMUNE_FOTO_MAX} fotoğraf</span>
      </div>
      {note && <div role="status" style={{ fontSize: "0.75rem", color: "#9a6700" }}>{note}</div>}
      {state.items.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {state.items.map((item, index) => (
            <div key={item.key} style={{ position: "relative", width: size, height: size }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.preview || item.url} alt={`Ürün fotoğrafı ${index + 1}`} style={{ width: size, height: size, objectFit: "cover", borderRadius: 8, border: "1px solid var(--color-border)" }} />
              <button type="button" aria-label={`Fotoğraf ${index + 1} kaldır`} disabled={disabled}
                onClick={() => { setNote(""); onChange(removeFoto(state, item.key)); }}
                style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: 10, border: "none", background: "var(--color-danger, #ff3b30)", color: "#fff", cursor: "pointer", fontSize: 12, lineHeight: "20px", padding: 0 }}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
