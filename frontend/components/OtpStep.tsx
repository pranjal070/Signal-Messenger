"use client";
import { useEffect, useState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { OtpInput } from "./OtpInput";
import { api } from "@/services/api";

interface Props {
  email: string;
  purpose: "register" | "reset";
  expiresIn: number;               // seconds until the emailed code expires
  resendIn: number;                // initial resend cooldown (seconds)
  onVerify: (code: string) => Promise<void>;
  onBack: () => void;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Enter the emailed 6-digit code. Shows the code expiry countdown and a resend button with cooldown. */
export function OtpStep({ email, purpose, expiresIn, resendIn, onVerify, onBack }: Props) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(resendIn);
  const [expires, setExpires] = useState(expiresIn);

  useEffect(() => {
    const t = setInterval(() => { setCooldown((c) => Math.max(0, c - 1)); setExpires((e) => Math.max(0, e - 1)); }, 1000);
    return () => clearInterval(t);
  }, []);

  const submit = async (c: string) => {
    if (c.length < 6 || busy) return;
    setBusy(true); setError(null); setInfo(null);
    try { await onVerify(c); } catch (e) { setError((e as Error).message); setCode(""); } finally { setBusy(false); }
  };

  const resend = async () => {
    setError(null); setInfo(null);
    try {
      const r = await api.resendOtp(email, purpose);
      setCooldown(r.resend_in); setExpires(r.expires_in); setCode(""); setInfo("A new code is on its way.");
    } catch (e) {
      const m = (e as Error).message;
      const wait = /(\d+)s/.exec(m);
      if (wait) setCooldown(Number(wait[1]));
      setError(m);
    }
  };

  return (
    <div className="space-y-6">
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-signal-soft text-signal"><MailCheck className="h-7 w-7" /></div>
        <h2 className="text-2xl font-semibold">Check your email</h2>
        <p className="mt-1 text-sm text-ink-2">We sent a 6-digit code to <b className="break-all">{email}</b>. Check your spam folder if you don&apos;t see it.</p>
      </div>
      <OtpInput value={code} onChange={setCode} onComplete={submit} disabled={busy} />
      <p className={`text-center text-sm ${expires === 0 ? "font-medium text-red-500" : "text-ink-2"}`} aria-live="polite">
        {expires > 0 ? <>Code expires in <b>{mmss(expires)}</b></> : "This code has expired — request a new one."}
      </p>
      {error && <p role="alert" className="text-center text-sm text-red-500">{error}</p>}
      {info && <p role="status" className="text-center text-sm text-emerald-600">{info}</p>}
      <button className="btn-primary w-full py-3" disabled={busy || code.length < 6 || expires === 0} onClick={() => submit(code)}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
      </button>
      <div className="flex justify-between text-sm">
        <button className="font-medium text-ink-2 hover:text-ink" onClick={onBack}>← Change email</button>
        <button className="font-medium text-signal disabled:text-ink-3" disabled={cooldown > 0} onClick={resend}>{cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}</button>
      </div>
    </div>
  );
}
