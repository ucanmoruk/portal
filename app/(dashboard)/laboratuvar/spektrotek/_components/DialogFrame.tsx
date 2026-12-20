'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import ui from './dialogs.module.css';

export default function DialogFrame({ title, subtitle, icon, children, footer, onClose, busy = false, compact = false, labelId }: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  compact?: boolean;
  labelId: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return <dialog ref={dialog} className={`${ui.dialog} ${compact ? ui.compact : ''}`} aria-labelledby={labelId} onCancel={event => { if (event.target !== event.currentTarget) return; event.preventDefault(); event.stopPropagation(); if (!busy) onClose(); }}>
    <header className={ui.header}>
      <div className={ui.heading}>
        {icon && <span className={ui.headingIcon} aria-hidden="true">{icon}</span>}
        <div><h2 id={labelId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      </div>
      <button className={ui.close} type="button" aria-label="Pencereyi kapat" disabled={busy} onClick={onClose}><X size={19}/></button>
    </header>
    <div className={ui.body}>{children}</div>
    {footer && <footer className={ui.footer}>{footer}</footer>}
  </dialog>;
}
