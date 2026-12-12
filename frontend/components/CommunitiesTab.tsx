"use client";
import { Plus, Users } from "lucide-react";
import { Avatar } from "./Avatar";
import { useChat } from "@/hooks/useChat";
import { formatListTime, previewText } from "@/services/format";

/** "Communities" tab: all your group chats in one place, plus a New group shortcut. */
export function CommunitiesTab({ onNewGroup }: { onNewGroup: () => void }) {
  const { conversations, me, openConversation, state } = useChat();
  const groups = conversations.filter((c) => c.type === "group");
  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar">
      <h1 className="px-5 pb-2 pt-4 text-2xl font-bold">Communities</h1>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        <button onClick={onNewGroup} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-hover">
          <span className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-signal-soft text-signal"><Users className="h-6 w-6" /><span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-signal text-white ring-2 ring-sidebar"><Plus className="h-3.5 w-3.5" /></span></span>
          <span className="text-[15px] font-semibold">New group</span>
        </button>
        <p className="px-3 pb-1 pt-4 text-sm font-semibold text-ink-2">Your groups</p>
        {groups.map((g) => (
          <button key={g.id} onClick={() => openConversation(g.id)} aria-current={state.activeId === g.id ? "true" : undefined}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${state.activeId === g.id ? "bg-selected" : "hover:bg-hover"}`}>
            <Avatar name={g.name ?? "Group"} url={g.avatar_url} color={g.avatar_color} group={!g.avatar_url} size={48} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2"><p className="truncate text-[15px] font-semibold">{g.name}</p><span className="shrink-0 text-xs text-ink-3">{g.last_message ? formatListTime(g.last_message.created_at) : ""}</span></div>
              <p className="truncate text-sm text-ink-2">{g.members.length} members · {previewText(g.last_message, me.id, true)}</p>
            </div>
            {g.unread_count > 0 && <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-signal px-1.5 text-[11px] font-bold text-white">{g.unread_count}</span>}
          </button>
        ))}
        {!groups.length && (
          <div className="flex flex-col items-center px-8 py-12 text-center"><p className="text-sm font-semibold">No groups yet</p><p className="mt-1 text-xs text-ink-2">Create a group to chat with several people at once.</p>
            <button className="btn-primary mt-4" onClick={onNewGroup}><Users className="h-4 w-4" />New group</button></div>
        )}
      </div>
    </div>
  );
}
