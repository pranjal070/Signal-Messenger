"use client";
import { useEffect } from "react";
import { X } from "lucide-react";

interface Props { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; width?: string; back?: () => void }

export function Modal({ title, onClose, children, footer, width = "max-w-md", back }: Props) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}
        className={`flex max-h-[90dvh] w-full ${width} animate-pop flex-col overflow-hidden rounded-t-2xl bg-surface shadow-2xl sm:rounded-2xl`}>
        <div className="flex items-center gap-2 border-b border-line px-5 py-4">
          {back && <button onClick={back} className="text-sm font-medium text-signal hover:underline">Back</button>}
          <h2 className="flex-1 text-center text-base font-semibold sm:text-left">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="icon-btn -mr-2 h-8 w-8"><X className="h-5 w-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}
