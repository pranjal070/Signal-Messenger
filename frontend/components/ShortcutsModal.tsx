"use client";
import { Modal } from "./Modal";

const GROUPS: { title: string; rows: [string[], string][] }[] = [
  { title: "Navigate", rows: [
    [["Ctrl / ⌘", "K"], "Search conversations"], [["/"], "Search conversations"],
    [["Alt", "↑"], "Previous conversation"], [["Alt", "↓"], "Next conversation"],
    [["Esc"], "Close panel or dialog"],
  ] },
  { title: "Actions", rows: [
    [["Alt", "N"], "New message"], [["Alt", "G"], "New group"],
    [["Alt", "M"], "Focus the message box"], [["Alt", "I"], "Show / hide chat info"],
    [["Alt", "T"], "Toggle dark mode"], [["?"], "Show this list"],
  ] },
  { title: "Composer", rows: [[["Enter"], "Send message"], [["Shift", "Enter"], "New line"]] },
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} width="max-w-lg">
      <div className="space-y-5 px-5 py-4">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-3">{g.title}</h3>
            <ul className="divide-y divide-line">
              {g.rows.map(([keys, label]) => (
                <li key={label + keys.join("")} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>{label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {keys.map((k, i) => <span key={i} className="flex items-center gap-1">{i > 0 && <span className="text-ink-3">+</span>}<kbd className="rounded-md border border-line bg-hover px-1.5 py-0.5 font-mono text-xs font-semibold">{k}</kbd></span>)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
