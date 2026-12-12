"use client";
import { useState } from "react";
import { Ban, Check, Loader2, ShieldAlert, Trash2 } from "lucide-react";
import { ConfirmModal } from "./ConfirmModal";
import { useChat } from "@/hooks/useChat";
import { convTitle } from "@/services/format";
import type { Conversation } from "@/types";

/** Replaces the composer while someone's first-contact request is undecided. */
export function RequestBar({ conv }: { conv: Conversation }) {
  const { me, acceptRequest, deleteRequest, blockRequest } = useChat();
  const [busy, setBusy] = useState<null | "accept" | "delete">(null);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const name = convTitle(conv, me.id);
  const run = async (kind: "accept" | "delete", fn: () => Promise<void>) => { setBusy(kind); try { await fn(); } finally { setBusy(null); } };

  return (
    <div role="region" aria-label="Message request" className="border-t border-line bg-panel px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
      <p className="flex items-start gap-2 text-sm text-ink-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-signal" />
        <span><b className="text-ink">{name}</b> wants to message you. They won&apos;t know you&apos;ve read this, and you can&apos;t reply, until you accept.</span></p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button className="btn bg-red-500/10 font-semibold text-red-500 hover:bg-red-500/20" disabled={!!busy} onClick={() => setConfirmBlock(true)}><Ban className="h-4 w-4" />Block</button>
        <button className="btn-secondary" disabled={!!busy} onClick={() => run("delete", () => deleteRequest(conv))}>{busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}Delete</button>
        <button className="btn-primary" disabled={!!busy} onClick={() => run("accept", () => acceptRequest(conv))}>{busy === "accept" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Accept</button>
      </div>
      {confirmBlock && <ConfirmModal title={`Block ${name}?`} confirmLabel="Block" danger onClose={() => setConfirmBlock(false)}
        text={`${name} won't be able to message or call you, and won't see your status. They are not told that they were blocked. You can unblock them any time in Settings → Privacy.`}
        onConfirm={() => blockRequest(conv)} />}
    </div>
  );
}

/** Shown instead of the composer when I blocked this person. */
export function BlockedBar({ conv }: { conv: Conversation }) {
  const { me, unblockUser } = useChat();
  const [busy, setBusy] = useState(false);
  const other = conv.members.find((m) => m.user.id !== me.id)?.user;
  return (
    <div role="region" aria-label="Blocked contact" className="flex items-center gap-3 border-t border-line bg-panel px-4 py-3">
      <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-ink-2"><Ban className="h-4 w-4 shrink-0 text-red-500" />You blocked {other?.display_name ?? "this person"}. Unblock to send messages.</p>
      <button className="btn-primary shrink-0" disabled={busy || !other} onClick={async () => { setBusy(true); try { await unblockUser(other!.id); } finally { setBusy(false); } }}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}Unblock</button>
    </div>
  );
}
