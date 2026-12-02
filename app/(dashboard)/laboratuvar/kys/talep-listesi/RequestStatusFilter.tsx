"use client";
import { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { KYS_REQUEST_STATUSES } from "@/lib/kysRequestStatusFilter";
import s from "./status-filter.module.css";

export default function RequestStatusFilter({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  const box = useRef<HTMLDetailsElement>(null), allInput = useRef<HTMLInputElement>(null);
  const all = value.length === KYS_REQUEST_STATUSES.length;
  useEffect(() => { if (allInput.current) allInput.current.indeterminate = value.length > 0 && !all; }, [all, value.length]);
  useEffect(() => {
    const close = (event: PointerEvent) => { if (box.current && !box.current.contains(event.target as Node)) box.current.open = false; };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return <details ref={box} className={s.filter} onKeyDown={e => { if (e.key === "Escape" && box.current) { box.current.open = false; box.current.querySelector("summary")?.focus(); } }}>
    <summary aria-label="Durum filtresi">{all ? "Tüm durumlar" : value.length ? `${value.length} durum seçili` : "Durum seçilmedi"}<ChevronDown size={14} aria-hidden="true" /></summary>
    <div className={s.options} role="group" aria-label="Gösterilecek talep durumları">
      <label className={s.all}><input ref={allInput} type="checkbox" checked={all} onChange={e => onChange(e.target.checked ? [...KYS_REQUEST_STATUSES] : [])} />Tüm durumlar</label>
      {KYS_REQUEST_STATUSES.map(status => <label key={status}><input type="checkbox" checked={value.includes(status)} onChange={e => onChange(e.target.checked ? [...value, status] : value.filter(item => item !== status))} />{status === "Silindi" ? "Silinen talepler" : status}</label>)}
    </div>
  </details>;
}
