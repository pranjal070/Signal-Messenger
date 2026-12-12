"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Loader2, Mail, MessageCircle, ShieldCheck, Users } from "lucide-react";
import { AvatarPicker, AVATAR_COLORS } from "@/components/AvatarPicker";
import { Logo } from "@/components/Logo";
import { OrbitBackground } from "@/components/OrbitBackground";
import { OtpStep } from "@/components/OtpStep";
import { PasswordField, isStrong } from "@/components/PasswordField";
import { useAuth } from "@/hooks/useAuth";
import { api, type OtpSent } from "@/services/api";

type View = "login" | "reg-email" | "reg-otp" | "reg-profile" | "forgot-email" | "forgot-otp" | "forgot-new" | "forgot-done";
/** Word-by-word entrance (blur + rise). `grad` adds a flowing gradient; the key restarts the animation per view. */
function Words({ text, base = 0, step = 0.09, grad, mint }: { text: string; base?: number; step?: number; grad?: boolean; mint?: boolean }) {
  return <>{text.split(" ").map((w, i) => (
    <span key={w + i} className={`word-reveal inline-block ${grad ? "grad-text" : ""} ${mint ? "mint-text" : ""}`} style={{ animationDelay: `${base + i * step}s` }}>{w}{"\u00A0"}</span>
  ))}</>;
}
const Heading = ({ children }: { children: string }) => <h2 className="text-3xl font-extrabold tracking-tight"><Words text={children} grad /></h2>;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export default function LoginPage() {
  const { user, loading, signIn } = useAuth();
  const router = useRouter();
  const [view, setView] = useState<View>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [sent, setSent] = useState<OtpSent | null>(null);
  const [token, setToken] = useState("");           // signup_token or reset_token
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [avatar, setAvatar] = useState<{ url: string | null; color: string }>({ url: null, color: AVATAR_COLORS[0] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => { if (!loading && user) router.replace("/chat"); }, [loading, user, router]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("expired") || sessionStorage.getItem("signal_expired")) {
      setNotice("Your session has expired. Please log in again.");
      sessionStorage.removeItem("signal_expired");
    }
  }, []);

  const go = (v: View) => { setView(v); setError(null); };
  const guard = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const validEmail = EMAIL_RE.test(email.trim());
  const cleanEmail = email.trim().toLowerCase();

  const doLogin = () => guard(async () => {
    const r = await api.login(cleanEmail, password);
    signIn(r.access_token, r.user);
    router.replace("/chat");
  });
  const sendCode = (next: View, flow: "register" | "forgot") => guard(async () => {
    setSent(flow === "register" ? await api.registerRequestOtp(cleanEmail) : await api.forgotPassword(cleanEmail));
    go(next);
  });
  const finishRegister = () => guard(async () => {
    if (!name.trim()) throw new Error("Please enter your name");
    if (!isStrong(password)) throw new Error("Choose a stronger password");
    if (password !== confirm) throw new Error("Passwords don't match");
    const r = await api.register({ signup_token: token, display_name: name.trim(), password, username: username || undefined, avatar_url: avatar.url, avatar_color: avatar.color });
    signIn(r.access_token, r.user);
    router.replace("/chat");
  });
  const finishReset = () => guard(async () => {
    if (!isStrong(password)) throw new Error("Choose a stronger password");
    if (password !== confirm) throw new Error("Passwords don't match");
    await api.resetPassword(token, password);
    setPassword(""); setConfirm(""); go("forgot-done");
  });

  const features = [
    [MessageCircle, "Real-time messaging", "Instant delivery, typing indicators and read receipts."],
    [Users, "Groups with admin controls", "Create groups, add members and manage roles."],
    [ShieldCheck, "Privacy-first design", "A clean, calm interface inspired by Signal."],
  ] as const;

  const err = error && <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>;
  const emailField = (
    <label className="relative block text-sm font-semibold">Email address
      <Mail className="pointer-events-none absolute left-3.5 top-[2.35rem] h-[18px] w-[18px] text-ink-3" />
      <input autoFocus type="email" inputMode="email" autoComplete="email" className="input mt-1.5 pl-11" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoCapitalize="none" />
    </label>
  );
  const back = (to: View, label = "Back") => <button type="button" onClick={() => go(to)} className="mb-2 flex items-center gap-1 text-sm font-medium text-ink-2 hover:text-ink"><ArrowLeft className="h-4 w-4" />{label}</button>;
  const spinner = <Loader2 className="h-4 w-4 animate-spin" />;

  return (
    <div className="login-root flex min-h-[100dvh]">
      <div className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-gradient-to-br from-[#2b7bff] via-[#1356ee] to-[#0a39c0] p-12 text-white lg:flex xl:p-16">
        <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-[#5aa2ff]/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 right-0 h-[28rem] w-[28rem] rounded-full bg-[#00c2ff]/25 blur-3xl" />
        <OrbitBackground variant="panel" />
        <div className="fade-up relative z-10 flex items-center gap-3"><Logo size={44} /><span className="text-2xl font-semibold tracking-tight">Signal</span></div>
        <div className="relative z-10">
          <h1 className="text-5xl font-extrabold leading-[1.08] tracking-tight xl:text-6xl">
            <Words text="Say hello" base={0.1} /><br /><Words text="to" base={0.4} /><Words text="privacy." base={0.55} mint />
          </h1>
          <ul className="mt-10 space-y-6">
            {features.map(([Icon, t, d], i) => (
              <li key={t} className="fade-up flex gap-4" style={{ animationDelay: `${0.9 + i * 0.14}s` }}>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-[0_8px_24px_-8px_rgba(0,20,120,.6)] backdrop-blur"><Icon className="h-6 w-6" /></span>
                <span><span className="block text-lg font-bold">{t}</span><span className="text-sm text-white/80">{d}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative z-10 text-xs text-white/65">Demo project · Not affiliated with Signal Foundation</p>
      </div>

      <div className="login-right relative flex flex-1 items-center justify-center overflow-hidden p-5">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#3a76f0]/10 blur-3xl" />
        <div className="login-form relative w-full max-w-[430px] animate-slideUp">
          <div className="mb-8 flex flex-col items-center lg:hidden"><Logo size={64} /><h1 className="mt-3 text-xl font-semibold">Signal</h1></div>

          {view === "login" && (
            <form onSubmit={(e) => { e.preventDefault(); doLogin(); }} className="space-y-5">
              <div><Heading>Welcome back</Heading><p className="mt-1 text-sm text-ink-2">Log in with your email and password.</p></div>
              {notice && <p role="status" className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">{notice}</p>}
              {emailField}
              <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
              {err}
              <button className="btn-primary w-full py-3" disabled={busy || !validEmail || !password}>{busy ? spinner : <>Log in<ArrowRight className="h-4 w-4" /></>}</button>
              <div className="flex justify-between text-sm">
                <button type="button" className="font-medium text-signal" onClick={() => { setPassword(""); go("forgot-email"); }}>Forgot password?</button>
                <button type="button" className="font-medium text-signal" onClick={() => { setPassword(""); go("reg-email"); }}>Create account</button>
              </div>
            </form>
          )}

          {view === "reg-email" && (
            <form onSubmit={(e) => { e.preventDefault(); sendCode("reg-otp", "register"); }} className="space-y-5">
              {back("login", "Back to log in")}
              <div><Heading>Create your account</Heading><p className="mt-1 text-sm text-ink-2">Enter your email. We&apos;ll send a 6-digit code to verify it&apos;s yours.</p></div>
              {emailField}
              {err}
              <button className="btn-primary w-full py-3" disabled={busy || !validEmail}>{busy ? spinner : <>Send verification code<ArrowRight className="h-4 w-4" /></>}</button>
            </form>
          )}

          {view === "reg-otp" && sent && (
            <OtpStep email={cleanEmail} purpose="register" expiresIn={sent.expires_in} resendIn={sent.resend_in} onBack={() => go("reg-email")}
              onVerify={async (code) => { const r = await api.registerVerifyOtp(cleanEmail, code); setToken(r.signup_token); go("reg-profile"); }} />
          )}

          {view === "reg-profile" && (
            <div className="space-y-5">
              <div><Heading>Set up your profile</Heading><p className="mt-1 flex items-center gap-1.5 text-sm text-emerald-600"><CheckCircle2 className="h-4 w-4" />{cleanEmail} verified</p></div>
              <AvatarPicker name={name} url={avatar.url} color={avatar.color} token={token} onChange={setAvatar} />
              <label className="block text-sm font-medium">Your name
                <input autoFocus className="input mt-1.5" maxLength={64} value={name} onChange={(e) => setName(e.target.value)} placeholder="First and last name" autoComplete="name" />
              </label>
              <label className="block text-sm font-medium">Username <span className="font-normal text-ink-3">(optional — generated if blank)</span>
                <input className="input mt-1.5" maxLength={32} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} placeholder="letters, numbers, underscore" autoCapitalize="none" />
              </label>
              <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="new-password" showRules />
              <PasswordField label="Confirm password" value={confirm} onChange={setConfirm} autoComplete="new-password" onEnter={finishRegister} />
              {err}
              <button className="btn-primary w-full py-3" disabled={busy || !name.trim() || !isStrong(password) || password !== confirm} onClick={finishRegister}>{busy ? spinner : "Create account"}</button>
            </div>
          )}

          {view === "forgot-email" && (
            <form onSubmit={(e) => { e.preventDefault(); sendCode("forgot-otp", "forgot"); }} className="space-y-5">
              {back("login", "Back to log in")}
              <div><Heading>Reset your password</Heading><p className="mt-1 text-sm text-ink-2">Enter your account email and we&apos;ll send a verification code.</p></div>
              {emailField}
              {err}
              <button className="btn-primary w-full py-3" disabled={busy || !validEmail}>{busy ? spinner : <>Send code<ArrowRight className="h-4 w-4" /></>}</button>
            </form>
          )}

          {view === "forgot-otp" && sent && (
            <OtpStep email={cleanEmail} purpose="reset" expiresIn={sent.expires_in} resendIn={sent.resend_in} onBack={() => go("forgot-email")}
              onVerify={async (code) => { const r = await api.forgotVerifyOtp(cleanEmail, code); setToken(r.reset_token); setPassword(""); setConfirm(""); go("forgot-new"); }} />
          )}

          {view === "forgot-new" && (
            <div className="space-y-5">
              <div><Heading>Choose a new password</Heading><p className="mt-1 text-sm text-ink-2">You&apos;ll be signed out on all devices.</p></div>
              <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" showRules autoFocus />
              <PasswordField label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" onEnter={finishReset} />
              {err}
              <button className="btn-primary w-full py-3" disabled={busy || !isStrong(password) || password !== confirm} onClick={finishReset}>{busy ? spinner : "Update password"}</button>
            </div>
          )}

          {view === "forgot-done" && (
            <div className="space-y-5 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600"><CheckCircle2 className="h-7 w-7" /></div>
              <Heading>Password updated</Heading>
              <p className="text-sm text-ink-2">You can now log in with your new password.</p>
              <button className="btn-primary w-full py-3" onClick={() => go("login")}>Back to log in</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
