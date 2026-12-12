"use client";
import { useEffect, useState } from "react";
import { Check, Loader2, Search, UserPlus, UserRound } from "lucide-react";
import { Avatar } from "./Avatar";
import { UserProfile } from "./UserProfile";
import { api } from "@/services/api";
import { useChat } from "@/hooks/useChat";
import type { User } from "@/types";

interface Props {
  onPick?: (u: User) => void;           // single-pick mode (start chat)
  selected?: number[];                  // multi-select mode
  onToggle?: (u: User) => void;
  exclude?: number[];
  autoFocus?: boolean;
}

/** Contacts + directory search. Empty query lists contacts; typing searches all Signal users. */
export function PeopleList({ onPick, selected, onToggle, exclude = [], autoFocus }: Props) {
  const { me, presenceOf } = useChat();
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<(User & { is_contact?: boolean })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [profile, setProfile] = useState<(User & { is_contact?: boolean }) | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const rows = q.trim()
          ? await api.searchUsers(q.trim())
          : (await api.contacts()).map((c) => ({ ...c.user, is_contact: true }));
        if (alive) { setPeople(rows.filter((u) => u.id !== me.id && !exclude.includes(u.id))); setError(null); }
      } catch (e) { if (alive) setError((e as Error).message); }
      finally { if (alive) setLoading(false); }
    }, q ? 250 : 0);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const looksLikeId = /^(\+?[\d\s\-()]{7,}|@?[a-zA-Z0-9_]{3,})$/.test(q.trim());
  const addByIdentifier = async () => {
    setAdding(true);
    try {
      const c = await api.addContact({ identifier: q.trim() });
      (onPick ?? onToggle)?.(c.user);
    } catch (e) { setError((e as Error).message); }
    finally { setAdding(false); }
  };

  if (profile && onPick) {
    return <UserProfile user={profile} isContact={!!profile.is_contact} online={presenceOf(profile).is_online} onBack={() => setProfile(null)} onMessage={onPick} />;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-4 pb-2 pt-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
          <input autoFocus={autoFocus} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or username, or type an exact email" aria-label="Search people" className="input pl-9" />
        </div>
      </div>
      <p className="px-5 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-ink-3">{q.trim() ? "Search results" : "Contacts"}</p>
      <div className="min-h-[200px] flex-1 overflow-y-auto px-2 pb-3">
        {loading && <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-signal" /></div>}
        {error && <p className="px-3 py-4 text-sm text-red-500">{error}</p>}
        {!loading && !error && people.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-ink-2">
            {q.trim() ? "No Signal users found." : "No contacts yet. Search for a username or phone number to add one."}
          </div>
        )}
        {people.map((u) => {
          const on = selected?.includes(u.id);
          return (
            <div key={u.id} className="flex items-center gap-1 rounded-xl pr-2 transition hover:bg-hover">
            <button onClick={() => (onToggle ? onToggle(u) : onPick?.(u))}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left">
              <Avatar name={u.display_name} url={u.avatar_url} color={u.avatar_color} size={42} online={presenceOf(u).is_online} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{u.display_name}</p>
                <p className="truncate text-xs text-ink-2">@{u.username}{u.phone ? ` · ${u.phone}` : ""}</p>
              </div>
              {selected && <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${on ? "border-signal bg-signal text-white" : "border-line"}`}>{on && <Check className="h-3.5 w-3.5" />}</span>}
              {!selected && q.trim() && !u.is_contact && <span className="text-xs font-semibold text-signal">New</span>}
            </button>
            {onPick && !selected && <button aria-label={`View profile of ${u.display_name}`} title="View profile" onClick={() => setProfile(u)} className="icon-btn h-8 w-8 shrink-0"><UserRound className="h-4 w-4" /></button>}
            </div>
          );
        })}
        {q.trim() && looksLikeId && !loading && !people.some((p) => p.username === q.trim().replace(/^@/, "").toLowerCase()) && (
          <button onClick={addByIdentifier} disabled={adding} className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-hover">
            <span className="flex h-[42px] w-[42px] items-center justify-center rounded-full bg-signal-soft text-signal">{adding ? <Loader2 className="h-5 w-5 animate-spin" /> : <UserPlus className="h-5 w-5" />}</span>
            <span className="text-sm"><span className="font-semibold">Add “{q.trim()}”</span><br /><span className="text-xs text-ink-2">Look up this exact username or phone number</span></span>
          </button>
        )}
      </div>
    </div>
  );
}
