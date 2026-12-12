"use client";
import { Modal } from "./Modal";

export function ComingSoonBadge() {
  return <span className="rounded-full bg-signal-soft px-2 py-0.5 text-[11px] font-semibold text-signal">Coming soon</span>;
}

/** Shown when a placeholder feature (calls, stories, …) is clicked. */
export function ComingSoonModal({ feature, icon, onClose }: { feature: string; icon: React.ReactNode; onClose: () => void }) {
  return (
    <Modal title={feature} onClose={onClose} footer={<button className="btn-primary" onClick={onClose}>Got it</button>}>
      <div className="flex flex-col items-center px-8 py-10 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-signal-soft text-signal">{icon}</div>
        <p className="text-lg font-semibold">{feature} are coming soon</p>
        <p className="mt-2 text-sm text-ink-2">This is a placeholder in the demo — messaging, groups, reactions and attachments are fully working.</p>
      </div>
    </Modal>
  );
}

export function ComingSoonPane({ title, text, icon }: { title: string; text: string; icon: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-signal-soft text-signal">{icon}</div>
      <p className="text-lg font-semibold">{title}</p>
      <p className="mt-1 text-sm text-ink-2">{text}</p>
      <div className="mt-3"><ComingSoonBadge /></div>
    </div>
  );
}
