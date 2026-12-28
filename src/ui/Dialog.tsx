import { Close } from "pixelarticons/react";
import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "../i18n/index.ts";

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), { t } = useI18n();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><h2>{title}</h2><button aria-label={t.close} title={t.close} onClick={onClose}><Close /></button></header>
      {children}
    </dialog>
  );
}
