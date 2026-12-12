"use client";
import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { ChatHeader } from "./ChatHeader";
import { Composer } from "./Composer";
import { MessageList } from "./MessageList";
import { BlockedBar, RequestBar } from "./RequestBar";
import { useChat } from "@/hooks/useChat";
import type { Conversation, Message } from "@/types";

interface Props { conv: Conversation; infoOpen: boolean; onBack: () => void; onInfo: () => void; onCall: (k: "Voice calls" | "Video calls") => void; onLeave: () => void }

export function ChatPanel({ conv, infoOpen, onBack, onInfo, onCall, onLeave }: Props) {
  const { state } = useChat();
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  useEffect(() => setReplyTo(null), [conv.id]);
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-panel">
      <ChatHeader conv={conv} infoOpen={infoOpen} onBack={onBack} onInfo={onInfo} onCall={onCall} onLeave={onLeave} />
      {state.socket !== "open" && (
        <div role="status" className="flex items-center justify-center gap-2 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
          <WifiOff className="h-3.5 w-3.5" />{state.socket === "connecting" ? "Connecting…" : "Connection lost. Reconnecting…"}
        </div>
      )}
      <MessageList conv={conv} messages={state.messages[conv.id] ?? []} onReply={setReplyTo} />
      {conv.request?.incoming && conv.request.status === "pending" ? <RequestBar conv={conv} />
        : conv.blocked_by_me ? <BlockedBar conv={conv} />
        : (
          <>
            {conv.request && !conv.request.incoming && (
              <p role="status" className="border-t border-line bg-panel px-4 pt-2 text-center text-xs text-ink-2">Message request sent. You can chat freely once they accept.</p>
            )}
            <Composer conv={conv} replyTo={replyTo} clearReply={() => setReplyTo(null)} />
          </>
        )}
    </div>
  );
}
