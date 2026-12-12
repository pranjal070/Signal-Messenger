"use client";
import { useRef, useState } from "react";
import { Camera, Loader2, X } from "lucide-react";
import { Avatar } from "./Avatar";
import { Modal } from "./Modal";
import { PeopleList } from "./PeopleList";
import { AVATAR_COLORS } from "./AvatarPicker";
import { api } from "@/services/api";
import { useChat } from "@/hooks/useChat";
import type { User } from "@/types";

export function NewGroupModal({ onClose }: { onClose: () => void }) {
  const { createGroup } = useChat();
  const [step, setStep] = useState<1 | 2>(1);
  const [members, setMembers] = useState<User[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(AVATAR_COLORS[0]);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const toggle = (u: User) => setMembers((m) => (m.some((x) => x.id === u.id) ? m.filter((x) => x.id !== u.id) : [...m, u]));
  const upload = async (f?: File) => {
    if (!f) return;
    try { setAvatar((await api.uploadAvatar(f)).url); } catch (e) { setError((e as Error).message); }
  };
  const create = async () => {
    if (!name.trim()) return setError("Give your group a name");
    setBusy(true); setError(null);
    try { await createGroup({ name: name.trim(), description: description.trim() || undefined, avatar_url: avatar, avatar_color: color, member_ids: members.map((m) => m.id) }); onClose(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };

  if (step === 1) {
    return (
      <Modal title="Add group members" onClose={onClose}
        footer={<button className="btn-primary" disabled={!members.length} onClick={() => setStep(2)}>Next{members.length ? ` (${members.length})` : ""}</button>}>
        <div className="flex h-[min(65dvh,520px)] flex-col">
          {members.length > 0 && (
            <div className="flex flex-wrap gap-2 px-4 pt-3">
              {members.map((m) => (
                <span key={m.id} className="flex items-center gap-1.5 rounded-full bg-signal-soft py-1 pl-1 pr-2 text-xs font-semibold text-signal">
                  <Avatar name={m.display_name} url={m.avatar_url} color={m.avatar_color} size={20} />{m.display_name.split(" ")[0]}
                  <button aria-label={`Remove ${m.display_name}`} onClick={() => toggle(m)}><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
          )}
          <PeopleList autoFocus selected={members.map((m) => m.id)} onToggle={toggle} />
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="New group" onClose={onClose} back={() => setStep(1)}
      footer={<button className="btn-primary" disabled={busy || !name.trim()} onClick={create}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Create group</button>}>
      <div className="space-y-5 p-5">
        <div className="flex flex-col items-center gap-3">
          <div className="relative">
            <Avatar name={name || "Group"} url={avatar} color={color} size={88} group={!avatar} />
            <button aria-label="Upload group photo" onClick={() => file.current?.click()} className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full bg-signal text-white shadow"><Camera className="h-4 w-4" /></button>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
          </div>
          <div className="flex gap-2">{AVATAR_COLORS.map((c) => <button key={c} aria-label={`Colour ${c}`} onClick={() => { setColor(c); setAvatar(null); }} className={`h-6 w-6 rounded-full ring-offset-2 ring-offset-surface ${color === c && !avatar ? "ring-2 ring-signal" : ""}`} style={{ background: c }} />)}</div>
        </div>
        <label className="block text-sm font-medium">Group name
          <input autoFocus className="input mt-1.5" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Weekend plans" />
        </label>
        <label className="block text-sm font-medium">Description <span className="font-normal text-ink-3">(optional)</span>
          <input className="input mt-1.5" maxLength={255} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <p className="text-xs text-ink-2">{members.length} member{members.length === 1 ? "" : "s"} selected. You will be the group admin.</p>
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      </div>
    </Modal>
  );
}
