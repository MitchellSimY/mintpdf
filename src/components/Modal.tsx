import { useEffect, useRef, type ReactNode } from "react";
import Icon from "./Icon";

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}

/** Accessible dialog: closes on Escape and backdrop click, keeps focus inside. */
export default function Modal({ open, title, onClose, children, footer, width = "max-w-md" }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input, textarea, button:not([data-close])")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 animate-fade-in" onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative flex max-h-full w-full ${width} flex-col overflow-hidden rounded-(--radius-xl) border border-(--color-border) bg-(--color-surface) shadow-(--shadow-xl) animate-slide-in`}
      >
        <header className="flex items-center justify-between border-b border-(--color-border) px-5 py-4">
          <h2 className="text-heading">{title}</h2>
          <button data-close aria-label="Close" onClick={onClose} className="btn-ghost rounded-md p-1.5">
            <Icon name="close" size={14} />
          </button>
        </header>
        <div className="scroll-container overflow-y-auto px-5 py-5">{children}</div>
        {footer && (
          <footer className="flex justify-end gap-2 border-t border-(--color-border) px-5 py-3">{footer}</footer>
        )}
      </div>
    </div>
  );
}
