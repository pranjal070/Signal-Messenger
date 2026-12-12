"use client";
import { Users } from "lucide-react";
import { Modal } from "./Modal";
import { PeopleList } from "./PeopleList";
import { useChat } from "@/hooks/useChat";

export function NewChatModal({ onClose, onNewGroup }: { onClose: () => void; onNewGroup: () => void }) {
  const { startDirect } = useChat();
  return (
    <Modal title="New message" onClose={onClose}>
      <div className="flex h-[min(70dvh,560px)] flex-col">
        <button onClick={onNewGroup} className="mx-4 mt-3 flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-hover">
          <span className="flex h-[42px] w-[42px] items-center justify-center rounded-full bg-signal text-white"><Users className="h-5 w-5" /></span>
          <span className="text-sm font-semibold">New group</span>
        </button>
        <PeopleList autoFocus onPick={async (u) => { await startDirect(u.id); onClose(); }} />
      </div>
    </Modal>
  );
}
