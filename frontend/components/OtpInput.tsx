"use client";
import { useRef } from "react";

/** Six single-digit boxes with auto-advance, backspace and paste support. */
export function OtpInput({ value, onChange, disabled, onComplete }: { value: string; onChange: (v: string) => void; disabled?: boolean; onComplete?: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");
  const set = (v: string) => { onChange(v); if (v.length === 6) onComplete?.(v); };

  return (
    <div className="flex justify-center gap-2 sm:gap-3">
      {digits.map((d, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el; }} value={d} disabled={disabled} inputMode="numeric" autoComplete="one-time-code"
          aria-label={`Digit ${i + 1}`} maxLength={1} autoFocus={i === 0}
          className="h-14 w-11 rounded-xl border border-line bg-surface text-center text-2xl font-semibold outline-none transition focus:border-signal focus:ring-2 focus:ring-signal/20 sm:w-12"
          onChange={(e) => {
            const ch = e.target.value.replace(/\D/g, "").slice(-1);
            if (!ch) return;
            const next = (value.slice(0, i) + ch + value.slice(i + 1)).slice(0, 6);
            set(next);
            refs.current[Math.min(i + 1, 5)]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace") {
              e.preventDefault();
              set(value.slice(0, i) + value.slice(i + 1));
              refs.current[Math.max(i - (d ? 0 : 1), 0)]?.focus();
            } else if (e.key === "ArrowLeft") refs.current[Math.max(i - 1, 0)]?.focus();
            else if (e.key === "ArrowRight") refs.current[Math.min(i + 1, 5)]?.focus();
          }}
          onPaste={(e) => {
            e.preventDefault();
            const t = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
            if (t) { set(t); refs.current[Math.min(t.length, 5)]?.focus(); }
          }} />
      ))}
    </div>
  );
}
