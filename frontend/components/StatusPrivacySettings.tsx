"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Search } from "lucide-react";
import { Avatar } from "./Avatar";
import { api } from "@/services/api";
import { useToast } from "@/hooks/useToast";
import type { StatusPrivacy, StatusPrivacyMode } from "@/types";

const OPTIONS: { mode: StatusPrivacyMode; title: string; desc: string }[] = [
  { mode: "contacts", title: "All contacts", desc: "Everyone you've saved or chatted with can see your status." },
  { mode: "except", title: "All contacts except…", desc: "Hide your status from the contacts you pick." },
  { mode: "only", title: "Only share with…", desc: "Only the contacts you pick can see it. Everyone else is excluded." },
  { mode: "nobody", title: "Nobody", desc: "No one can see your status updates." },
];

/** Settings → Privacy → Status privacy. Changes apply at once to your existing, unexpired statuses too. */
export function StatusPrivacySettings() {
  const { toast } = useToast();
  const [saved, setSaved] = useState<StatusPrivacy | null>(null);
  const [mode, setMode] = useState<StatusPrivacyMode>("contacts");
  const [exc, setExc] = useState<number[]>([]);
  const [only, setOnly] = useState<number[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = (p: StatusPrivacy) => { setSaved(p); setMode(p.mode); setExc(p.except_ids); setOnly(p.only_ids); };
  const load = () => api.statusPrivacy().then((p) => { apply(p); setError(null); }).catch((e) => setError((e as Error).message));
  useEffect(() => { load(); }, []);

  const list = mode === "only" ? only : exc;
  const setList = mode === "only" ? setOnly : setExc;
  const toggle = (id: number) => setList((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));
  const dirty = !!saved && (mode !== saved.mode || !sameSet(exc, saved.except_ids) || !sameSet(only, saved.only_ids));
  const invalid = mode === "only" && only.length === 0;
  const contacts = useMemo(() => (saved?.contacts ?? []).filter((u) => !q.trim() || `${u.display_name} ${u.username}`.toLowerCase().includes(q.trim().toLowerCase())), [saved, q]);

  const save = async () => {
    setBusy(true);
    try { apply(await api.saveStatusPrivacy({ mode, except_ids: exc, only_ids: only })); toast({ kind: "success", title: "Status privacy saved", body: "Applied to your current and future updates." }); }
    catch (e) { toast({ kind: "error", title: "Couldn't save", body: (e as Error).message }); }
    finally { setBusy(false); }
  };

  if (error && !saved) return <p role="alert" className="text-sm text-red-500">{error} <button className="font-semibold underline" onClick={load}>Retry</button></p>;
  if (!saved) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-signal" aria-label="Loading status privacy" /></div>;

  return (
    <section aria-label="Status privacy">
      <p className="text-sm text-ink-2">Choose who can see your status updates. People you hide it from can&apos;t see it or download it, and don&apos;t learn that they were excluded.</p>
      <div role="radiogroup" aria-label="Who can see my status" className="mt-3 space-y-2">
        {OPTIONS.map((o) => (
          <button key={o.mode} role="radio" aria-checked={mode === o.mode} onClick={() => { setMode(o.mode); setQ(""); }}
            className={`flex w-full items-start gap-3 rounded-xl border-2 p-3.5 text-left transition ${mode === o.mode ? "border-signal bg-signal-soft" : "border-line hover:bg-hover"}`}>
            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${mode === o.mode ? "border-signal" : "border-line"}`}>{mode === o.mode && <span className="h-2.5 w-2.5 rounded-full bg-signal" />}</span>
            <span><span className="block text-sm font-semibold">{o.title}{o.mode === "except" && exc.length > 0 && <span className="font-normal text-ink-2"> · {exc.length} hidden</span>}{o.mode === "only" && only.length > 0 && <span className="font-normal text-ink-2"> · {only.length} selected</span>}</span><span className="mt-0.5 block text-xs text-ink-2">{o.desc}</span></span>
          </button>
        ))}
      </div>

      {(mode === "except" || mode === "only") && (
        <div className="mt-4 rounded-xl border border-line">
          <div className="border-b border-line p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-3">{mode === "except" ? "Hide my status from" : "Share my status only with"}</p>
            <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" /><input className="input pl-9" placeholder="Search contacts" aria-label="Search contacts" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </div>
          <ul className="max-h-72 overflow-y-auto" aria-label="Contacts">
            {saved.contacts.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-2">You have no contacts yet. People you chat with or add will show up here.</li>}
            {saved.contacts.length > 0 && contacts.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-2">No contacts match.</li>}
            {contacts.map((u) => {
              const on = list.includes(u.id);
              return (
                <li key={u.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-hover">
                    <input type="checkbox" className="peer sr-only" checked={on} onChange={() => toggle(u.id)} />
                    <Avatar name={u.display_name} url={u.avatar_url} color={u.avatar_color} size={38} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{u.display_name}</span><span className="block truncate text-xs text-ink-2">@{u.username}</span></span>
                    <span aria-hidden className={`flex h-5 w-5 items-center justify-center rounded border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-signal/50 ${on ? "border-signal bg-signal text-white" : "border-line"}`}>{on && <Check className="h-3.5 w-3.5" />}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {invalid && <p role="alert" className="mt-2 text-xs text-amber-600 dark:text-amber-400">Pick at least one contact, or choose Nobody.</p>}
      <div className="mt-4 flex items-center gap-3">
        <button className="btn-primary" disabled={!dirty || busy || invalid} onClick={save}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save changes</button>
        {dirty && !busy && <button className="btn-ghost" onClick={() => apply(saved)}>Discard</button>}
      </div>
    </section>
  );
}
