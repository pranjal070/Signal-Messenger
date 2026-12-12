"use client";
import { useRef, useState } from "react";
import { Camera, Check, LogOut, MessageCircle, MoreVertical, Pencil, Phone, ShieldCheck, UserMinus, UserPlus, Video, X, Crown, Timer, Ban } from "lucide-react";
import { Avatar } from "./Avatar";
import { AddMembersModal } from "./AddMembersModal";
import { ConfirmModal } from "./ConfirmModal";
import { Dropdown } from "./Dropdown";
import { api } from "@/services/api";
import { useChat } from "@/hooks/useChat";
import { useToast } from "@/hooks/useToast";
import { DISAPPEAR_OPTIONS, convTitle, disappearLabel, formatLastSeen, otherMember } from "@/services/format";
import type { Conversation } from "@/types";

export function InfoPanel({ conv, onClose, onCall }: { conv: Conversation; onClose: () => void; onCall: (k: "Voice calls" | "Video calls") => void }) {
  const { me, presenceOf, replaceConversation, startDirect, leaveConversation, blockUser, unblockUser } = useChat();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(conv.name ?? "");
  const [desc, setDesc] = useState(conv.description ?? "");
  const [addOpen, setAddOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: "leave" } | { kind: "block" } | { kind: "remove"; id: number; name: string }>(null);
  const file = useRef<HTMLInputElement>(null);
  const isGroup = conv.type === "group";
  const isAdmin = conv.my_role === "admin";
  const other = otherMember(conv, me.id);

  const run = async (fn: () => Promise<unknown>, fail = "Something went wrong") => {
    try { await fn(); } catch (e) { toast({ kind: "error", title: fail, body: (e as Error).message }); }
  };
  const save = () => run(async () => {
    if (!name.trim()) throw new Error("Group name can't be empty");
    replaceConversation(await api.updateGroup(conv.id, { name: name.trim(), description: desc.trim() }));
    setEditing(false);
  }, "Couldn't update group");
  const uploadPhoto = (f?: File) => f && run(async () => {
    const { url } = await api.uploadAvatar(f);
    replaceConversation(await api.updateGroup(conv.id, { avatar_url: url }));
  }, "Couldn't update photo");

  const canTimer = !isGroup || isAdmin;
  const setTimer = (seconds: number) => run(async () => replaceConversation(await api.setDisappearing(conv.id, seconds)), "Couldn't change the timer");

  const members = [...conv.members].sort((a, b) => (a.role === b.role ? a.user.display_name.localeCompare(b.user.display_name) : a.role === "admin" ? -1 : 1));

  return (
    <aside className="flex h-full w-full flex-col bg-panel" aria-label="Conversation info">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3.5">
        <h2 className="flex-1 text-base font-semibold">{isGroup ? "Group info" : "Contact info"}</h2>
        <button aria-label="Close info" onClick={onClose} className="icon-btn"><X className="h-5 w-5" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col items-center px-6 pb-4 pt-6 text-center">
          <div className="relative">
            <Avatar name={convTitle(conv, me.id)} url={isGroup ? conv.avatar_url : other?.avatar_url} color={isGroup ? conv.avatar_color : other?.avatar_color} group={isGroup && !conv.avatar_url} size={96} />
            {isGroup && isAdmin && (
              <>
                <button aria-label="Change group photo" onClick={() => file.current?.click()} className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full bg-signal text-white shadow"><Camera className="h-4 w-4" /></button>
                <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { uploadPhoto(e.target.files?.[0]); e.target.value = ""; }} />
              </>
            )}
          </div>
          {editing ? (
            <div className="mt-4 w-full space-y-2 text-left">
              <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label="Group name" autoFocus />
              <textarea className="input resize-none" rows={2} value={desc} maxLength={255} placeholder="Add a description" onChange={(e) => setDesc(e.target.value)} aria-label="Group description" />
              <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={() => { setEditing(false); setName(conv.name ?? ""); setDesc(conv.description ?? ""); }}>Cancel</button><button className="btn-primary" onClick={save}><Check className="h-4 w-4" />Save</button></div>
            </div>
          ) : (
            <>
              <div className="mt-3 flex items-center gap-1.5">
                <h3 className="text-xl font-semibold">{convTitle(conv, me.id)}</h3>
                {isGroup && isAdmin && <button aria-label="Edit group" onClick={() => setEditing(true)} className="icon-btn h-8 w-8"><Pencil className="h-4 w-4" /></button>}
              </div>
              {isGroup ? <p className="mt-1 text-sm text-ink-2">{conv.description || `Group · ${conv.members.length} members`}</p>
                : <p className="mt-1 text-sm text-ink-2">@{other?.username}{other?.phone ? ` · ${other.phone}` : ""}</p>}
              {!isGroup && other && <p className="mt-1 text-xs text-ink-3">{presenceOf(other).is_online ? "online" : formatLastSeen(presenceOf(other).last_seen)}</p>}
            </>
          )}
        </div>

        <div className="px-5 pb-4">
          <div className="rounded-xl border border-line p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-3"><Timer className="h-3.5 w-3.5" />Disappearing messages</p>
            <p className="mt-1 text-xs text-ink-2">
              {conv.disappear_seconds ? `New messages disappear ${disappearLabel(conv.disappear_seconds)} after they are read.` : "New messages stay until deleted."}
              {!canTimer && " Only admins can change this."}
            </p>
            <div role="radiogroup" aria-label="Disappearing messages timer" className="mt-3 grid grid-cols-3 gap-1.5">
              {DISAPPEAR_OPTIONS.map((o) => {
                const on = conv.disappear_seconds === o.seconds;
                return (
                  <button key={o.seconds} role="radio" aria-checked={on} disabled={!canTimer} onClick={() => !on && setTimer(o.seconds)}
                    className={`rounded-lg border px-2 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${on ? "border-signal bg-signal-soft text-signal" : "border-line hover:bg-hover"}`}>{o.label}</button>
                );
              })}
            </div>
          </div>
        </div>

        {!isGroup && other && (
          <div className="space-y-4 px-5 pb-6">
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => onCall("Voice calls")} className="btn-secondary flex-col gap-1 py-3 text-xs"><Phone className="h-5 w-5" />Voice call</button>
              <button onClick={() => onCall("Video calls")} className="btn-secondary flex-col gap-1 py-3 text-xs"><Video className="h-5 w-5" />Video call</button>
            </div>
            <div className="rounded-xl border border-line p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-3">About</p><p className="mt-1 text-sm">{other.about}</p></div>
            {other.is_bot ? null : conv.blocked_by_me
              ? <button onClick={() => run(() => unblockUser(other.id), "Couldn't unblock")} className="btn-secondary w-full justify-start"><Ban className="h-4 w-4" />Unblock {other.display_name}</button>
              : <button onClick={() => setConfirm({ kind: "block" })} className="btn-danger w-full justify-start"><Ban className="h-4 w-4" />Block {other.display_name}</button>}
            <p className="flex items-start gap-2 text-xs text-ink-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-signal" />Messages in this demo are stored in the app database, not end-to-end encrypted.</p>
          </div>
        )}

        {isGroup && (
          <div className="px-2 pb-6">
            <div className="flex items-center justify-between px-3 py-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">{conv.members.length} members</p>
              {isAdmin && <button onClick={() => setAddOpen(true)} className="flex items-center gap-1.5 text-sm font-semibold text-signal hover:underline"><UserPlus className="h-4 w-4" />Add</button>}
            </div>
            {members.map((m) => {
              const isMe = m.user.id === me.id;
              return (
                <div key={m.user.id} className="group flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-hover">
                  <Avatar name={m.user.display_name} url={m.user.avatar_url} color={m.user.avatar_color} size={40} online={isMe || presenceOf(m.user).is_online} />
                  <button disabled={isMe} onClick={() => startDirect(m.user.id)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-sm font-semibold">{isMe ? "You" : m.user.display_name}</p>
                    <p className="truncate text-xs text-ink-2">{m.user.about}</p>
                  </button>
                  {m.role === "admin" && <span className="flex items-center gap-1 rounded-full bg-signal-soft px-2 py-0.5 text-[11px] font-semibold text-signal"><Crown className="h-3 w-3" />Admin</span>}
                  {isAdmin && !isMe && (
                    <Dropdown trigger={(_, t) => <button aria-label={`Manage ${m.user.display_name}`} onClick={t} className="icon-btn h-8 w-8"><MoreVertical className="h-4 w-4" /></button>}>
                      {(close) => (
                        <>
                          <button className="menu-item" onClick={() => { startDirect(m.user.id); close(); }}><MessageCircle className="h-4 w-4" />Message</button>
                          <button className="menu-item" onClick={() => { run(async () => replaceConversation(await api.setRole(conv.id, m.user.id, m.role === "admin" ? "member" : "admin")), "Couldn't change role"); close(); }}>
                            <Crown className="h-4 w-4" />{m.role === "admin" ? "Remove admin" : "Make admin"}</button>
                          <button className="menu-item text-red-500" onClick={() => { setConfirm({ kind: "remove", id: m.user.id, name: m.user.display_name }); close(); }}><UserMinus className="h-4 w-4" />Remove from group</button>
                        </>
                      )}
                    </Dropdown>
                  )}
                </div>
              );
            })}
            <button onClick={() => setConfirm({ kind: "leave" })} className="btn-danger mx-3 mt-4 w-[calc(100%-1.5rem)] justify-start"><LogOut className="h-4 w-4" />Leave group</button>
          </div>
        )}
      </div>
      {addOpen && <AddMembersModal conv={conv} onClose={() => setAddOpen(false)} />}
      {confirm?.kind === "block" && other && <ConfirmModal title={`Block ${other.display_name}?`} confirmLabel="Block" danger onClose={() => setConfirm(null)}
        text={`${other.display_name} won't be able to message or call you, and won't see your status. They are not told that they were blocked. You can unblock them any time here or in Settings → Privacy.`}
        onConfirm={() => run(() => blockUser(other.id), "Couldn't block")} />}
      {confirm?.kind === "leave" && <ConfirmModal title="Leave group?" text="You will no longer receive messages from this group." confirmLabel="Leave" danger onClose={() => setConfirm(null)} onConfirm={() => run(async () => { await leaveConversation(conv.id); onClose(); }, "Couldn't leave group")} />}
      {confirm?.kind === "remove" && <ConfirmModal title="Remove member?" text={`${confirm.name} will be removed from this group.`} confirmLabel="Remove" danger onClose={() => setConfirm(null)}
        onConfirm={() => run(async () => { await api.removeMember(conv.id, confirm.id); const c = await api.conversation(conv.id); replaceConversation(c); }, "Couldn't remove member")} />}
    </aside>
  );
}
