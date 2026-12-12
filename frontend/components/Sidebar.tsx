"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Inbox, LogOut, Moon, Search, Settings, Sun, SquarePen, X, Loader2, MessageSquarePlus, AlertTriangle } from "lucide-react";
import { Avatar } from "./Avatar";
import { ConversationItem } from "./ConversationItem";
import { Dropdown } from "./Dropdown";
import { Logo } from "./Logo";
import { RequestsList } from "./RequestsList";
import { api } from "@/services/api";
import { useAuth } from "@/hooks/useAuth";
import { useChat } from "@/hooks/useChat";
import { useTheme } from "@/hooks/useTheme";
import { convTitle, otherMember, previewText } from "@/services/format";
import type { Contact } from "@/types";

export function Sidebar({ onNew }: { onNew: () => void }) {
  const { me, conversations, requests, state, openConversation, startDirect, typingNames, presenceOf, reload } = useChat();
  const { signOut } = useAuth();
  const { isDark, toggle } = useTheme();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"all" | "unread" | "requests">("all");
  const unreadOnly = tab === "unread";
  const [contacts, setContacts] = useState<Contact[]>([]);

  // contacts matching the query (so you can start a new chat straight from search)
  useEffect(() => {
    if (!q.trim()) { setContacts([]); return; }
    const t = setTimeout(() => api.contacts(q.trim()).then(setContacts).catch(() => setContacts([])), 200);
    return () => clearTimeout(t);
  }, [q]);

  const term = q.trim().toLowerCase();
  const list = useMemo(() => conversations.filter((c) => {
    if (unreadOnly && !c.unread_count) return false;
    if (!term) return true;
    const names = [convTitle(c, me.id), ...c.members.map((m) => `${m.user.display_name} ${m.user.username}`)].join(" ").toLowerCase();
    return names.includes(term) || previewText(c.last_message, me.id, false).toLowerCase().includes(term);
  }), [conversations, term, unreadOnly, me.id]);
  const newContacts = contacts.filter((c) => !conversations.some((cv) => cv.type === "direct" && otherMember(cv, me.id)?.id === c.user.id));

  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar">
      <div className="flex items-center gap-2 px-3 pb-2 pt-3">
        <Dropdown align="left" trigger={(_, t) => (
          <button aria-label="Profile menu" onClick={t} className="rounded-full transition hover:opacity-80"><Avatar name={me.display_name} url={me.avatar_url} color={me.avatar_color} size={38} /></button>)}>
          {(close) => (
            <>
              <div className="flex items-center gap-3 px-3 py-2"><Avatar name={me.display_name} url={me.avatar_url} color={me.avatar_color} size={40} /><div className="min-w-0"><p className="truncate text-sm font-semibold">{me.display_name}</p><p className="truncate text-xs text-ink-2">@{me.username}</p></div></div>
              <div className="my-1 h-px bg-line" />
              <button className="menu-item" onClick={() => { close(); router.push("/settings"); }}><Settings className="h-4 w-4" />Settings</button>
              <button className="menu-item" onClick={() => { toggle(); close(); }}>{isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{isDark ? "Light mode" : "Dark mode"}</button>
              <button className="menu-item text-red-500" onClick={() => { signOut(); router.replace("/login"); }}><LogOut className="h-4 w-4" />Log out</button>
            </>
          )}
        </Dropdown>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search conversations" className="w-full rounded-full bg-hover py-2 pl-9 pr-8 text-sm outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-signal/30" />
          {q && <button aria-label="Clear search" onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink"><X className="h-4 w-4" /></button>}
        </div>
        <button aria-label="New message" title="New message" onClick={onNew} className="icon-btn"><SquarePen className="h-5 w-5" /></button>
      </div>
      <div className="flex gap-2 px-3 pb-2">
        {([["all", "All"], ["unread", "Unread"], ["requests", "Requests"]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${tab === k ? "bg-signal-soft text-signal" : "text-ink-2 hover:bg-hover"}`}>
            {label}{k === "requests" && requests.length > 0 && <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-signal px-1 text-[10px] font-bold text-white">{requests.length}</span>}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {state.loading && Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="flex animate-pulse items-center gap-3 px-3 py-3"><div className="h-12 w-12 rounded-full bg-hover" /><div className="flex-1 space-y-2"><div className="h-3 w-1/2 rounded bg-hover" /><div className="h-3 w-3/4 rounded bg-hover" /></div></div>
        ))}
        {!state.loading && state.error && (
          <div className="mx-3 mt-6 rounded-xl border border-line p-5 text-center"><AlertTriangle className="mx-auto h-7 w-7 text-amber-500" /><p className="mt-2 text-sm font-semibold">Couldn&apos;t load conversations</p><p className="mt-1 text-xs text-ink-2">{state.error}</p><button className="btn-primary mt-3" onClick={reload}>Try again</button></div>
        )}
        {tab === "requests" && !state.loading && <RequestsList />}
        {tab === "all" && !term && requests.length > 0 && (
          <button onClick={() => setTab("requests")} className="mb-1 flex w-full items-center gap-3 rounded-xl bg-signal-soft px-3 py-2.5 text-left transition hover:opacity-90">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-signal text-white"><Inbox className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Message requests</span><span className="block truncate text-xs text-ink-2">{requests.length} {requests.length === 1 ? "person wants" : "people want"} to message you</span></span>
            <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-signal px-1.5 text-[11px] font-bold text-white">{requests.length}</span>
          </button>
        )}
        {tab !== "requests" && !state.loading && !state.error && list.map((c) => {
          const other = otherMember(c, me.id);
          return <ConversationItem key={c.id} conv={c} meId={me.id} active={state.activeId === c.id} online={other ? presenceOf(other).is_online : false} typing={typingNames(c.id)} onOpen={openConversation} />;
        })}
        {tab !== "requests" && !state.loading && !state.error && !list.length && !newContacts.length && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <Logo size={56} />
            <p className="mt-4 text-sm font-semibold">{term ? "No matches" : unreadOnly ? "No unread conversations" : "No conversations yet"}</p>
            <p className="mt-1 text-xs text-ink-2">{term ? "Try a different name or message." : "Start a conversation with a contact."}</p>
            {!term && !unreadOnly && <button className="btn-primary mt-4" onClick={onNew}><MessageSquarePlus className="h-4 w-4" />New message</button>}
          </div>
        )}
        {tab !== "requests" && newContacts.length > 0 && (
          <>
            <p className="px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-ink-3">Contacts</p>
            {newContacts.map((c) => (
              <button key={c.id} onClick={() => { setQ(""); startDirect(c.user.id); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-hover">
                <Avatar name={c.user.display_name} url={c.user.avatar_url} color={c.user.avatar_color} size={40} />
                <div className="min-w-0"><p className="truncate text-sm font-semibold">{c.user.display_name}</p><p className="truncate text-xs text-ink-2">@{c.user.username}</p></div>
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
