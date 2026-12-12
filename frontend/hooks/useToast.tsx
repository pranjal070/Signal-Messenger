"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

type Kind = "info" | "success" | "error" | "message";
interface Toast { id: number; kind: Kind; title: string; body?: string; onClick?: () => void }
const Ctx = createContext<{ toast: (t: Omit<Toast, "id">) => void; enabled: boolean; setEnabled: (v: boolean) => void } | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [enabled, setEnabledState] = useState(true);
  const seq = useRef(0);

  useEffect(() => setEnabledState(localStorage.getItem("signal_toasts") !== "off"), []);
  const setEnabled = (v: boolean) => { setEnabledState(v); localStorage.setItem("signal_toasts", v ? "on" : "off"); };

  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));
  const toast = useCallback((t: Omit<Toast, "id">) => {
    const id = ++seq.current;
    setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
    setTimeout(() => dismiss(id), t.kind === "error" ? 6000 : 4500);
  }, []);

  const icon = (k: Kind) => k === "success" ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> : k === "error" ? <AlertCircle className="h-5 w-5 text-red-500" /> : <Info className="h-5 w-5 text-signal" />;

  return (
    <Ctx.Provider value={{ toast, enabled, setEnabled }}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} role="status" onClick={() => { t.onClick?.(); dismiss(t.id); }}
            className={`pointer-events-auto flex animate-slideUp items-start gap-3 rounded-xl border border-line bg-surface p-3 shadow-xl ${t.onClick ? "cursor-pointer hover:bg-hover" : ""}`}>
            <div className="mt-0.5">{icon(t.kind)}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{t.title}</p>
              {t.body && <p className="line-clamp-2 text-sm text-ink-2">{t.body}</p>}
            </div>
            <button aria-label="Dismiss" onClick={(e) => { e.stopPropagation(); dismiss(t.id); }} className="text-ink-3 hover:text-ink"><X className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useToast outside provider");
  return c;
};
