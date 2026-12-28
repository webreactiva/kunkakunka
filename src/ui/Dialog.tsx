import { Close } from "pixelarticons/react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useI18n } from "../i18n/index.ts";
import { keepFocus } from "../lib/focus.ts";

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), { t } = useI18n();
  useLayoutEffect(() => {
    const d = ref.current!, from = document.activeElement;
    if (!d.open) d.showModal();
    return () => { d.close(); requestAnimationFrame(() => keepFocus(from)); };
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><h2>{title}</h2><button aria-label={t.close} title={t.close} onClick={onClose}><Close /></button></header>
      {children}
    </dialog>
  );
}
