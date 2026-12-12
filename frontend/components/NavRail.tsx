"use client";
import { useRouter } from "next/navigation";
import { CircleDashed, MessageCircle, Moon, Phone, Settings, Sun, Users } from "lucide-react";
import { Logo } from "./Logo";
import { useChat } from "@/hooks/useChat";
import { useTheme } from "@/hooks/useTheme";

export type View = "chats" | "updates" | "communities" | "calls";

/** Desktop-only icon rail, like Signal Desktop's left navigation. */
export function NavRail({ view, onView, updatesDot = 0 }: { view: View; onView: (v: View) => void; updatesDot?: number }) {
  const { totalUnread } = useChat();
  const { isDark, toggle } = useTheme();
  const router = useRouter();
  const item = (v: View, label: string, icon: React.ReactNode, badge = 0) => (
    <button key={v} onClick={() => onView(v)} aria-label={label} title={label} aria-current={view === v}
      className={`relative flex h-11 w-11 items-center justify-center rounded-xl transition ${view === v ? "bg-signal-soft text-signal" : "text-ink-2 hover:bg-hover"}`}>
      {icon}
      {badge > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-signal px-1 text-[10px] font-bold text-white">{badge > 99 ? "99+" : badge}</span>}
    </button>
  );
  return (
    <nav className="hidden w-[68px] shrink-0 flex-col items-center gap-2 border-r border-line bg-sidebar py-4 md:flex" aria-label="Main navigation">
      <Logo size={36} className="mb-3" />
      {item("chats", "Chats", <MessageCircle className="h-[22px] w-[22px]" />, totalUnread)}
      {item("updates", "Updates", <CircleDashed className="h-[22px] w-[22px]" />, updatesDot)}
      {item("communities", "Communities", <Users className="h-[22px] w-[22px]" />)}
      {item("calls", "Calls", <Phone className="h-[22px] w-[22px]" />)}
      <div className="flex-1" />
      <button aria-label="Toggle dark mode" title={isDark ? "Light mode" : "Dark mode"} onClick={toggle} className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-2 transition hover:bg-hover">{isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}</button>
      <button aria-label="Settings" title="Settings" onClick={() => router.push("/settings")} className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-2 transition hover:bg-hover"><Settings className="h-5 w-5" /></button>
    </nav>
  );
}
