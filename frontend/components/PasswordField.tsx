"use client";
import { useState } from "react";
import { Check, Eye, EyeOff, X, Lock } from "lucide-react";

export const PASSWORD_RULES: [string, (p: string) => boolean][] = [
  ["At least 8 characters", (p) => p.length >= 8],
  ["Lowercase letter", (p) => /[a-z]/.test(p)],
  ["Uppercase letter", (p) => /[A-Z]/.test(p)],
  ["Number", (p) => /\d/.test(p)],
  ["Special character", (p) => /[^A-Za-z0-9]/.test(p)],
];
export const isStrong = (p: string) => PASSWORD_RULES.every(([, ok]) => ok(p)) && new TextEncoder().encode(p).length <= 72;

interface Props { label: string; value: string; onChange: (v: string) => void; autoComplete: string; showRules?: boolean; autoFocus?: boolean; onEnter?: () => void }

/** Password input with show/hide toggle and an optional live strength checklist. */
export function PasswordField({ label, value, onChange, autoComplete, showRules, autoFocus, onEnter }: Props) {
  const [show, setShow] = useState(false);
  const passed = PASSWORD_RULES.filter(([, ok]) => ok(value)).length;
  return (
    <div>
      <label className="block text-sm font-medium">{label}
        <div className="relative mt-1.5">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-3" />
          <input type={show ? "text" : "password"} className="input pl-11 pr-11" value={value} autoFocus={autoFocus} autoComplete={autoComplete} maxLength={72}
            onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onEnter?.()} />
          <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-ink-3 hover:text-ink">
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </label>
      {showRules && value && (
        <div className="mt-2 space-y-2">
          <div className="flex gap-1" aria-hidden>{PASSWORD_RULES.map((_, i) => <span key={i} className={`h-1 flex-1 rounded-full transition-colors ${i < passed ? (passed < 3 ? "bg-red-400" : passed < 5 ? "bg-amber-400" : "bg-emerald-500") : "bg-line"}`} />)}</div>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {PASSWORD_RULES.map(([t, ok]) => (
              <li key={t} className={`flex items-center gap-1 ${ok(value) ? "text-emerald-600" : "text-ink-3"}`}>{ok(value) ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}{t}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
