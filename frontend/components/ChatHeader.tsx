"use client";
import { ArrowLeft, Info, MoreVertical, Phone, Timer, Video, LogOut } from "lucide-react";
import { Avatar } from "./Avatar";
import { Dropdown } from "./Dropdown";
import { useChat } from "@/hooks/useChat";
import { convTitle, disappearLabel, formatLastSeen, otherMember } from "@/services/format";
import type { Conversation } from "@/types";

interface Props { conv: Conversation; infoOpen: boolean; onBack: () => void; onInfo: () => void; onCall: (kind: "Voice calls" | "Video calls") => void; onLeave: () => void }

export function ChatHeader({ conv, infoOpen, onBack, onInfo, onCall, onLeave }: Props) {
  const { me, presenceOf, typingNames } = useChat();
  const isGroup = conv.type === "group";
  const other = otherMember(conv, me.id);
  const typers = typingNames(conv.id);
  const p = other ? presenceOf(other) : null;
  const onlineCount = isGroup ? conv.members.filter((m) => m.user.id === me.id || presenceOf(m.user).is_online).length : 0;

  let subtitle: React.ReactNode;
  if (typers.length) subtitle = <span className="text-signal">{typers.join(", ")} typing…</span>;
  else if (isGroup) subtitle = `${conv.members.length} members · ${onlineCount} online`;
  else if (p?.is_online) subtitle = <span className="text-emerald-500">online</span>;
  else subtitle = formatLastSeen(p?.last_seen ?? null);

  return (
    <header className="flex items-center gap-2 border-b border-line bg-panel px-2 py-2.5 sm:px-4">
      <button aria-label="Back to chats" onClick={onBack} className="icon-btn md:hidden"><ArrowLeft className="h-5 w-5" /></button>
      <button onClick={onInfo} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left transition hover:bg-hover">
        <Avatar name={convTitle(conv, me.id)} url={isGroup ? conv.avatar_url : other?.avatar_url} color={isGroup ? conv.avatar_color : other?.avatar_color} group={isGroup && !conv.avatar_url} size={42} online={isGroup ? undefined : p?.is_online} />
        <div className="min-w-0">
          <h1 className="flex items-center gap-1.5 truncate text-[15px] font-semibold leading-tight">{convTitle(conv, me.id)}{conv.disappear_seconds > 0 && <Timer aria-label={`Disappearing messages: ${disappearLabel(conv.disappear_seconds)}`} className="h-3.5 w-3.5 shrink-0 text-signal" />}</h1>
          <p className="truncate text-xs text-ink-2">{subtitle}</p>
        </div>
      </button>
      <button aria-label="Video call" title="Video call" onClick={() => onCall("Video calls")} className="icon-btn"><Video className="h-5 w-5" /></button>
      <button aria-label="Voice call" title="Voice call" onClick={() => onCall("Voice calls")} className="icon-btn"><Phone className="h-5 w-5" /></button>
      <button aria-label="Conversation info" title="Conversation info" onClick={onInfo} className={`icon-btn ${infoOpen ? "bg-signal-soft text-signal" : ""}`}><Info className="h-5 w-5" /></button>
      <Dropdown trigger={(_, t) => <button aria-label="More options" onClick={t} className="icon-btn"><MoreVertical className="h-5 w-5" /></button>}>
        {(close) => (
          <>
            <button className="menu-item" onClick={() => { onInfo(); close(); }}><Info className="h-4 w-4" />{isGroup ? "Group info" : "Contact info"}</button>
            <button className="menu-item" onClick={() => { onInfo(); close(); }}><Timer className="h-4 w-4" />Disappearing messages</button>
            {isGroup && <button className="menu-item text-red-500" onClick={() => { onLeave(); close(); }}><LogOut className="h-4 w-4" />Leave group</button>}
          </>
        )}
      </Dropdown>
    </header>
  );
}
