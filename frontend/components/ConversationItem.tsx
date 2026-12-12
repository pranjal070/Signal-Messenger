"use client";
import { memo } from "react";
import { Avatar } from "./Avatar";
import { StatusIcon } from "./StatusIcon";
import { convTitle, formatListTime, otherMember, previewText } from "@/services/format";
import type { Conversation, User } from "@/types";

interface Props { conv: Conversation; meId: number; active: boolean; online: boolean; typing: string[]; onOpen: (id: number) => void }

function Impl({ conv, meId, active, online, typing, onOpen }: Props) {
  const isGroup = conv.type === "group";
  const other = otherMember(conv, meId) as User | undefined;
  const last = conv.last_message;
  const unread = conv.unread_count > 0;
  return (
    <button onClick={() => onOpen(conv.id)} aria-current={active ? "true" : undefined}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${active ? "bg-selected" : "hover:bg-hover"}`}>
      <Avatar name={convTitle(conv, meId)} url={isGroup ? conv.avatar_url : other?.avatar_url} color={isGroup ? conv.avatar_color : other?.avatar_color} group={isGroup && !conv.avatar_url} size={48} online={isGroup ? undefined : online} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className={`truncate text-[15px] ${unread ? "font-bold" : "font-semibold"}`}>{convTitle(conv, meId)}</p>
          <span className={`shrink-0 text-xs ${unread ? "font-semibold text-signal" : "text-ink-3"}`}>{last ? formatListTime(last.created_at) : ""}</span>
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p className={`flex min-w-0 items-center gap-1 truncate text-sm ${unread ? "font-medium text-ink" : "text-ink-2"}`}>
            {typing.length ? <span className="font-medium text-signal">{typing.join(", ")} typing…</span> : (
              <>
                {last && last.sender_id === meId && !last.is_deleted && <span className="shrink-0 text-ink-3"><StatusIcon status={last.status} /></span>}
                <span className="truncate">{previewText(last, meId, isGroup)}</span>
              </>
            )}
          </p>
          {unread && <span aria-label={`${conv.unread_count} unread`} className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-signal px-1.5 text-xs font-bold text-white">{conv.unread_count > 99 ? "99+" : conv.unread_count}</span>}
        </div>
      </div>
    </button>
  );
}
export const ConversationItem = memo(Impl);
