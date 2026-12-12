"use client";
import { useState } from "react";
import { ArrowLeft, Loader2, MessageCircle, ShieldCheck } from "lucide-react";
import { Avatar } from "./Avatar";
import type { User } from "@/types";

/** Another user's public profile with a Message button (shown inside the New message dialog). */
export function UserProfile({ user, isContact, online, onBack, onMessage }: { user: User; isContact: boolean; online: boolean; onBack: () => void; onMessage: (u: User) => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex min-h-[320px] flex-1 flex-col overflow-y-auto">
      <div className="px-3 pt-3"><button onClick={onBack} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-signal hover:bg-hover"><ArrowLeft className="h-4 w-4" />Back</button></div>
      <div className="flex flex-col items-center px-6 pb-4 pt-2 text-center">
        <Avatar name={user.display_name} url={user.avatar_url} color={user.avatar_color} size={96} online={online} />
        <h3 className="mt-3 text-xl font-semibold">{user.display_name}</h3>
        <p className="text-sm text-ink-2">@{user.username}</p>
        <p className="mt-3 max-w-xs text-sm">{user.about}</p>
        <button className="btn-primary mt-5 w-full max-w-xs" disabled={busy} onClick={async () => { setBusy(true); try { await onMessage(user); } finally { setBusy(false); } }}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}Message</button>
        {!isContact && <p className="mt-4 flex max-w-xs items-start gap-2 text-left text-xs text-ink-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-signal" />They don&apos;t know you yet. Your first message is sent as a message request, and they choose whether to accept it.</p>}
      </div>
    </div>
  );
}
