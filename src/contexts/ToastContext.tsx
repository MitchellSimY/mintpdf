import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import Icon from "../components/Icon";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  message: string;
  action?: ToastAction;
}

interface ToastValue {
  show: (kind: Toast["kind"], message: string, action?: ToastAction) => void;
}

const ToastContext = createContext<ToastValue | undefined>(undefined);
let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const show = useCallback(
    (kind: Toast["kind"], message: string, action?: ToastAction) => {
      const id = nextId++;
      setToasts((t) => [...t.slice(-2), { id, kind, message, action }]);
      setTimeout(() => dismiss(id), kind === "error" ? 9000 : 6000);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className="surface-elevated pointer-events-auto flex items-start gap-3 rounded-(--radius-lg) px-4 py-3 shadow-(--shadow-lg) animate-slide-in"
          >
            <span
              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                t.kind === "error"
                  ? "bg-(--color-error)"
                  : t.kind === "success"
                    ? "bg-(--color-success)"
                    : "bg-(--color-text-tertiary)"
              }`}
            />
            <p className="text-caption selectable flex-1">{t.message}</p>
            {t.action && (
              <button
                className="text-caption shrink-0 font-medium text-(--color-text-accent) hover:underline"
                onClick={() => {
                  t.action!.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button aria-label="Dismiss" className="btn-ghost -mr-1 rounded p-0.5" onClick={() => dismiss(t.id)}>
              <Icon name="close" size={12} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
