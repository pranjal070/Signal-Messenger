"use client";
import { CircleDashed, MessageCircle, Phone, Users } from "lucide-react";
import type { View } from "./NavRail";

/** WhatsApp-style bottom tab bar for phones: Chats · Updates · Communities · Calls. */
export function MobileTabs({ view, onView, unread, updatesDot }: { view: View; onView: (v: View) => void; unread: number; updatesDot: number }) {
  const tabs: [View, string, React.ReactNode, number][] = [
    ["chats", "Chats", <MessageCircle key="c" className="h-[22px] w-[22px]" />, unread],
    ["updates", "Updates", <CircleDashed key="u" className="h-[22px] w-[22px]" />, updatesDot],
    ["communities", "Communities", <Users key="g" className="h-[22px] w-[22px]" />, 0],
    ["calls", "Calls", <Phone key="p" className="h-[22px] w-[22px]" />, 0],
  ];
  return (
    <nav aria-label="Main tabs" className="grid shrink-0 grid-cols-4 border-t border-line bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden">
      {tabs.map(([v, label, icon, badge]) => (
        <button key={v} onClick={() => onView(v)} aria-current={view === v ? "page" : undefined} className="flex flex-col items-center gap-1 pb-2 pt-2.5">
          <span className={`relative flex h-8 w-16 items-center justify-center rounded-full transition-colors ${view === v ? "bg-signal-soft text-signal" : "text-ink-2"}`}>
            {icon}
            {badge > 0 && (v === "updates"
              ? <span className="absolute right-4 top-0.5 h-2.5 w-2.5 rounded-full bg-signal ring-2 ring-sidebar" />
              : <span className="absolute right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-signal px-1 text-[10px] font-bold text-white">{badge > 99 ? "99+" : badge}</span>)}
          </span>
          <span className={`text-[11px] ${view === v ? "font-semibold text-ink" : "text-ink-2"}`}>{label}</span>
        </button>
      ))}
    </nav>
  );
}
