"use client";
import { useState } from "react";
import { Ban, Check, Inbox, Loader2, Trash2 } from "lucide-react";
import { Avatar } from "./Avatar";
import { ConfirmModal } from "./ConfirmModal";
import { useChat } from "@/hooks/useChat";
import { convTitle, formatListTime, otherMember, previewText } from "@/services/format";
import type { Conversation } from "@/types";

function Item({ conv }: { conv: Conversation }) {
  const { me, openConversation, acceptRequest, deleteRequest, blockRequest, state } = useChat();
  const [busy, setBusy] = useState<null | "accept" | "delete">(null);
  const [confirm, setConfirm] = useState(false);
  const sender = otherMember(conv, me.id);
  const name = convTitle(conv, me.id);
  const last = conv.last_message;
  const run = async (kind: "accept" | "delete", fn: () => Promise<void>) => { setBusy(kind); try { await fn(); } finally { setBusy(null); } };
  return (
    <li className={`rounded-xl px-3 py-3 ${state.activeId === conv.id ? "bg-selected" : "hover:bg-hover"}`}>
      <button onClick={() => openConversation(conv.id)} className="flex w-full items-center gap-3 text-left" aria-label={`Open request from ${name}`}>
        <Avatar name={name} url={sender?.avatar_url} color={sender?.avatar_color} size={48} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2"><span className="truncate text-[15px] font-semibold">{name}</span><span className="shrink-0 text-xs text-ink-3">{last ? formatListTime(last.created_at) : ""}</span></span>
          <span className="mt-0.5 block truncate text-sm text-ink-2">{previewText(last, me.id, false)}</span>
        </span>
        {conv.unread_count > 0 && <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-signal px-1.5 text-[11px] font-bold text-white">{conv.unread_count}</span>}
      </button>
      <div className="mt-2.5 grid grid-cols-3 gap-2 pl-[60px]">
        <button className="btn bg-red-500/10 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/20" disabled={!!busy} onClick={() => setConfirm(true)}><Ban className="h-3.5 w-3.5" />Block</button>
        <button className="btn-secondary py-1.5 text-xs" disabled={!!busy} onClick={() => run("delete", () => deleteRequest(conv))}>{busy === "delete" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}Delete</button>
        <button className="btn-primary py-1.5 text-xs" disabled={!!busy} onClick={() => run("accept", () => acceptRequest(conv))}>{busy === "accept" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}Accept</button>
      </div>
      {confirm && <ConfirmModal title={`Block ${name}?`} confirmLabel="Block" danger onClose={() => setConfirm(false)}
        text={`${name} won't be able to message or call you, and won't see your status. They are not told that they were blocked. You can unblock them any time in Settings → Privacy.`}
        onConfirm={() => blockRequest(conv)} />}
    </li>
  );
}

/** Inbox of first-contact requests (shown in the sidebar under the Requests filter). */
export function RequestsList() {
  const { requests } = useChat();
  if (!requests.length) {
    return (
      <div className="flex flex-col items-center px-6 py-16 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-signal-soft text-signal"><Inbox className="h-7 w-7" /></span>
        <p className="mt-4 text-sm font-semibold">No message requests</p>
        <p className="mt-1 text-xs text-ink-2">When someone you haven&apos;t chatted with messages you, it shows up here first.</p>
      </div>
    );
  }
  return (
    <>
      <p className="px-3 pb-2 pt-1 text-xs text-ink-2">People you haven&apos;t chatted with. Nothing is shared with them until you accept.</p>
      <ul>{requests.map((c) => <Item key={c.id} conv={c} />)}</ul>
    </>
  );
}
