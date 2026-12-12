"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "./Modal";
import { PeopleList } from "./PeopleList";
import { api } from "@/services/api";
import { useChat } from "@/hooks/useChat";
import { useToast } from "@/hooks/useToast";
import type { Conversation, User } from "@/types";

export function AddMembersModal({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { replaceConversation } = useChat();
  const { toast } = useToast();
  const [sel, setSel] = useState<User[]>([]);
  const [busy, setBusy] = useState(false);
  const toggle = (u: User) => setSel((s) => (s.some((x) => x.id === u.id) ? s.filter((x) => x.id !== u.id) : [...s, u]));
  const add = async () => {
    setBusy(true);
    try { replaceConversation(await api.addMembers(conv.id, sel.map((u) => u.id))); toast({ kind: "success", title: `Added ${sel.length} member${sel.length > 1 ? "s" : ""}` }); onClose(); }
    catch (e) { toast({ kind: "error", title: "Couldn't add members", body: (e as Error).message }); setBusy(false); }
  };
  return (
    <Modal title="Add members" onClose={onClose} footer={<button className="btn-primary" disabled={!sel.length || busy} onClick={add}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Add{sel.length ? ` (${sel.length})` : ""}</button>}>
      <div className="flex h-[min(60dvh,480px)] flex-col">
        <PeopleList autoFocus selected={sel.map((u) => u.id)} onToggle={toggle} exclude={conv.members.map((m) => m.user.id)} />
      </div>
    </Modal>
  );
}
