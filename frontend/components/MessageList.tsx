"use client";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, Loader2, Timer } from "lucide-react";
import { MessageBubble } from "./MessageBubble";
import { Avatar } from "./Avatar";
import { useChat } from "@/hooks/useChat";
import { formatDayLabel, isSameDay } from "@/services/format";
import type { Conversation, Message } from "@/types";

export function MessageList({ conv, messages, onReply }: { conv: Conversation; messages: Message[]; onReply: (m: Message) => void }) {
  const { me, state, loadMore, deleteMessage, react, retryMessage, typingNames } = useChat();
  const ref = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const prepend = useRef<number | null>(null);
  const prevLen = useRef(0);
  const prevConv = useRef<number | null>(null);
  const [newCount, setNewCount] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const typers = typingNames(conv.id);
  const loading = state.loadingConv === conv.id && !state.loaded[conv.id];

  const toBottom = useCallback((smooth = false) => {
    const el = ref.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setNewCount(0);
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prevConv.current !== conv.id) { // switched chats → jump to the latest message
      prevConv.current = conv.id;
      toBottom();
    } else if (prepend.current !== null) { // older messages were added above → keep position
      el.scrollTop = el.scrollHeight - prepend.current;
      prepend.current = null;
    } else if (messages.length > prevLen.current) {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg.sender_id === me.id || nearBottom.current) toBottom(true);
      else setNewCount((c) => c + (messages.length - prevLen.current));
    } else if (typers.length && nearBottom.current) toBottom(true);
    prevLen.current = messages.length;
  }, [messages, conv.id, me.id, toBottom, typers.length]);

  const onScroll = async () => {
    const el = ref.current;
    if (!el) return;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (nearBottom.current) setNewCount(0);
    if (el.scrollTop < 80 && state.hasMore[conv.id] && !loadingMore) {
      setLoadingMore(true);
      prepend.current = el.scrollHeight;
      try { await loadMore(conv.id); } finally { setLoadingMore(false); if (prepend.current !== null && messages.length === prevLen.current) prepend.current = null; }
    }
  };

  if (loading) {
    return <div className="flex flex-1 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-signal" aria-label="Loading messages" /></div>;
  }

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={ref} onScroll={onScroll} className="h-full overflow-y-auto px-3 py-4 sm:px-6" role="log" aria-live="polite">
        {loadingMore && <div className="flex justify-center py-2"><Loader2 className="h-5 w-5 animate-spin text-ink-3" /></div>}
        {!state.hasMore[conv.id] && messages.length > 0 && <p className="mb-2 text-center text-xs text-ink-3">This is the start of your conversation</p>}
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center text-ink-2">
            <p className="text-sm">No messages yet. Say hello 👋</p>
          </div>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1], next = messages[i + 1];
          const newDay = !prev || !isSameDay(prev.created_at, m.created_at);
          const joined = (a?: Message) => a && !a.is_deleted && !a.is_system && !m.is_system && a.sender_id === m.sender_id && isSameDay(a.created_at, m.created_at) && Math.abs(+new Date(a.created_at) - +new Date(m.created_at)) < 5 * 60000;
          const first = newDay || !joined(prev);
          const last = !next || !isSameDay(next.created_at, m.created_at) || !joined(next);
          return (
            <div key={m.client_id ?? m.id}>
              {newDay && <div className="my-4 flex justify-center"><span className="text-xs font-semibold text-ink-3">{formatDayLabel(m.created_at)}</span></div>}
              {m.is_system ? (
                <div className="my-3 flex justify-center"><span className="flex max-w-[85%] items-center gap-1.5 px-3 py-1 text-center text-xs text-ink-3"><Timer className="h-3.5 w-3.5 shrink-0" />{m.body}</span></div>
              ) : <MessageBubble msg={m} conv={conv} meId={me.id} first={first} last={last} onReply={onReply} onDelete={deleteMessage} onReact={react} onRetry={retryMessage} onMediaLoad={() => nearBottom.current && toBottom()} />}
            </div>
          );
        })}
        {typers.length > 0 && (
          <div className="mt-2 flex items-end gap-2" aria-live="polite">
            {conv.type === "group" && <div className="w-7" />}
            <div className="flex items-center gap-2 rounded-2xl rounded-bl-md bg-bubble-in px-3.5 py-3">
              {[0, 1, 2].map((d) => <span key={d} className="h-2 w-2 animate-dot rounded-full bg-ink-3" style={{ animationDelay: `${d * 0.2}s` }} />)}
            </div>
            <span className="pb-1 text-xs text-ink-3">{typers.join(", ")} typing…</span>
          </div>
        )}
      </div>
      {newCount > 0 || !nearBottom.current ? (
        <button onClick={() => toBottom(true)} aria-label="Scroll to latest"
          className="absolute bottom-4 right-5 flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm font-semibold text-signal shadow-lg transition hover:bg-hover">
          <ArrowDown className="h-4 w-4" />{newCount > 0 && newCount}
        </button>
      ) : null}
    </div>
  );
}
