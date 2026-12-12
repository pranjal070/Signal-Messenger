"use client";
import { useEffect, useState } from "react";
import { Keyboard, Lock, MessageSquarePlus, Phone, Video } from "lucide-react";
import { CommunitiesTab } from "./CommunitiesTab";
import { MobileTabs } from "./MobileTabs";
import { StatusTab } from "./StatusTab";
import { ChatPanel } from "./ChatPanel";
import { ComingSoonModal, ComingSoonPane } from "./ComingSoon";
import { ConfirmModal } from "./ConfirmModal";
import { InfoPanel } from "./InfoPanel";
import { Logo } from "./Logo";
import { NavRail, type View } from "./NavRail";
import { NewChatModal } from "./NewChatModal";
import { NewGroupModal } from "./NewGroupModal";
import { ShortcutsModal } from "./ShortcutsModal";
import { Sidebar } from "./Sidebar";
import { useChat } from "@/hooks/useChat";
import { useStatusFeed } from "@/hooks/useStatusFeed";
import { useTheme } from "@/hooks/useTheme";

export function ChatApp() {
  const { active, openConversation, leaveConversation, state, totalUnread, conversations, requests } = useChat();
  const { toggle: toggleTheme } = useTheme();
  const status = useStatusFeed();
  const [view, setView] = useState<View>("chats");
  const [modal, setModal] = useState<null | "new" | "group" | "keys">(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [call, setCall] = useState<null | "Voice calls" | "Video calls">(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => setInfoOpen(false), [state.activeId]);

  // ---- keyboard shortcuts (physical keys via e.code, so Option/Alt on a Mac still works)
  useEffect(() => {
    const focusLater = (selector: string) => setTimeout(() => document.querySelector<HTMLElement>(selector)?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      const dialogOpen = !!document.querySelector('[role="dialog"]');
      const mod = e.ctrlKey || e.metaKey;
      const go = (fn: () => void) => { e.preventDefault(); fn(); };

      if (e.key === "Escape") {
        if (dialogOpen || modal) return;               // dialogs handle their own Escape
        if (infoOpen) go(() => setInfoOpen(false));
        return;
      }
      if (mod && !e.altKey && e.code === "KeyK") return go(() => { setView("chats"); focusLater('[aria-label="Search conversations"]'); });
      if (e.altKey && !mod) {
        if (e.code === "ArrowUp" || e.code === "ArrowDown") {
          if (dialogOpen || !conversations.length) return;
          const i = conversations.findIndex((c) => c.id === state.activeId);
          const n = e.code === "ArrowDown" ? (i < 0 ? 0 : Math.min(i + 1, conversations.length - 1)) : (i < 0 ? 0 : Math.max(i - 1, 0));
          return go(() => { setView("chats"); openConversation(conversations[n].id); });
        }
        if (dialogOpen) return;
        if (e.code === "KeyN") return go(() => setModal("new"));
        if (e.code === "KeyG") return go(() => setModal("group"));
        if (e.code === "KeyT") return go(toggleTheme);
        if (e.code === "KeyM" && active) return go(() => focusLater('[aria-label="Message"]'));
        if (e.code === "KeyI" && active) return go(() => setInfoOpen((o) => !o));
      }
      if (!typing && !mod && !e.altKey && !dialogOpen) {
        if (e.key === "/") return go(() => { setView("chats"); focusLater('[aria-label="Search conversations"]'); });
        if (e.key === "?") return go(() => setModal("keys"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [conversations, state.activeId, openConversation, active, infoOpen, modal, toggleTheme]);

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-surface">
      <NavRail view={view} onView={setView} updatesDot={status.unviewed} />
      <section className={`${active ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r border-line md:w-[320px] lg:w-[380px]`}>
        <div className="min-h-0 flex-1 overflow-hidden">
          {view === "chats" && <Sidebar onNew={() => setModal("new")} />}
          {view === "updates" && <StatusTab feed={status.feed} reload={status.reload} />}
          {view === "communities" && <CommunitiesTab onNewGroup={() => setModal("group")} />}
          {view === "calls" && (
            <div className="flex h-full flex-col bg-sidebar"><h1 className="px-5 pb-2 pt-4 text-2xl font-bold">Calls</h1>
              <div className="flex-1"><ComingSoonPane title="Calls" text="Voice and video call history will appear here." icon={<Phone className="h-8 w-8" />} /></div></div>
          )}
        </div>
        <MobileTabs view={view} onView={setView} unread={totalUnread + requests.length} updatesDot={status.unviewed} />
      </section>

      <main className={`${active ? "flex" : "hidden md:flex"} min-w-0 flex-1`}>
        {active ? (
          <>
            <ChatPanel conv={active} infoOpen={infoOpen} onBack={() => openConversation(null)} onInfo={() => setInfoOpen((o) => !o)} onCall={setCall} onLeave={() => setLeaving(true)} />
            {infoOpen && (
              <>
                <div className="fixed inset-0 z-30 bg-black/40 xl:hidden" onClick={() => setInfoOpen(false)} />
                <div className="fixed inset-y-0 right-0 z-40 w-full max-w-[400px] animate-slideIn border-l border-line shadow-2xl xl:static xl:z-auto xl:w-[340px] xl:max-w-none xl:animate-none xl:shadow-none">
                  <InfoPanel conv={active} onClose={() => setInfoOpen(false)} onCall={setCall} />
                </div>
              </>
            )}
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center bg-panel px-6 text-center">
            <Logo size={88} />
            <h1 className="mt-6 text-2xl font-semibold">Welcome to Signal</h1>
            <p className="mt-2 max-w-sm text-sm text-ink-2">Select a conversation from the list or start a new one. Messages are delivered in real time.</p>
            <button className="btn-primary mt-6" onClick={() => setModal("new")}><MessageSquarePlus className="h-4 w-4" />New message</button>
            <button onClick={() => setModal("keys")} className="mt-8 flex items-center gap-1.5 text-xs font-medium text-signal hover:underline"><Keyboard className="h-3.5 w-3.5" />Keyboard shortcuts (press ?)</button>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-3"><Lock className="h-3.5 w-3.5" />Demo build — not end-to-end encrypted</p>
          </div>
        )}
      </main>

      {modal === "new" && <NewChatModal onClose={() => setModal(null)} onNewGroup={() => setModal("group")} />}
      {modal === "keys" && <ShortcutsModal onClose={() => setModal(null)} />}
      {modal === "group" && <NewGroupModal onClose={() => setModal(null)} />}
      {call && <ComingSoonModal feature={call} icon={call === "Video calls" ? <Video className="h-8 w-8" /> : <Phone className="h-8 w-8" />} onClose={() => setCall(null)} />}
      {leaving && active && <ConfirmModal title="Leave group?" text="You will no longer receive messages from this group." confirmLabel="Leave" danger onClose={() => setLeaving(false)} onConfirm={() => leaveConversation(active.id)} />}
    </div>
  );
}
