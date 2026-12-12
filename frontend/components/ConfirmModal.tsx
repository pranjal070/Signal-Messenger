"use client";
import { useState } from "react";
import { Modal } from "./Modal";

export function ConfirmModal({ title, text, confirmLabel, danger, onConfirm, onClose }: { title: string; text: string; confirmLabel: string; danger?: boolean; onConfirm: () => Promise<void> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose} footer={
      <>
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className={danger ? "btn bg-red-500 text-white hover:bg-red-600" : "btn-primary"} disabled={busy}
          onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); onClose(); } }}>{confirmLabel}</button>
      </>}>
      <p className="px-5 py-6 text-sm text-ink-2">{text}</p>
    </Modal>
  );
}
