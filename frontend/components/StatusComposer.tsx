"use client";
import { useRef, useState } from "react";
import { Image as ImageIcon, Loader2, Send, Type, Video as VideoIcon } from "lucide-react";
import { Modal } from "./Modal";
import { api } from "@/services/api";

const COLORS = ["#3A76F0", "#E5603B", "#9B59B6", "#1FA37A", "#D6336C", "#0F766E", "#B45309", "#111827"];

export function StatusComposer({ initial, onClose, onPosted }: { initial: "text" | "image"; onClose: () => void; onPosted: () => void }) {
  const [kind, setKind] = useState<"text" | "image">(initial);
  const [text, setText] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/") && !f.type.startsWith("video/")) { setError("Please choose a photo or a video"); return; }
    if (f.size > 25 * 1024 * 1024) { setError("That file is over 25 MB"); return; }
    setError(null); setFile(f); setPreview(URL.createObjectURL(f));
  };
  const ready = kind === "text" ? !!text.trim() : !!file;
  const post = async () => {
    setBusy(true); setError(null);
    try {
      if (kind === "image" && file) {
        const up = await api.uploadStatusMedia(file);   // private storage, served only to people allowed to see it
        await api.createStatus({ kind: up.kind, body: text.trim(), bg_color: color, media: up.media });
      } else await api.createStatus({ kind: "text", body: text.trim(), bg_color: color });
      onPosted(); onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Modal title="New status" onClose={onClose} footer={<button className="btn-primary" disabled={!ready || busy} onClick={post}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Post status</button>}>
      <div className="p-4">
        <div className="mb-3 grid grid-cols-2 gap-2 rounded-xl bg-hover p-1">
          {([["text", "Text", Type], ["image", "Photo / video", ImageIcon]] as const).map(([k, label, Icon]) => (
            <button key={k} onClick={() => setKind(k)} className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${kind === k ? "bg-surface text-signal shadow-sm" : "text-ink-2"}`}><Icon className="h-4 w-4" />{label}</button>
          ))}
        </div>
        {kind === "text" ? (
          <>
            <div className="flex h-64 items-center justify-center rounded-2xl p-6 transition-colors" style={{ backgroundColor: color }}>
              <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Type a status"
                className="h-full w-full resize-none bg-transparent text-center text-2xl font-semibold text-white outline-none placeholder:text-white/60" />
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-2.5">
              {COLORS.map((c) => <button key={c} aria-label={`Background ${c}`} onClick={() => setColor(c)} className={`h-8 w-8 rounded-full ring-offset-2 ring-offset-surface transition ${color === c ? "ring-2 ring-signal" : ""}`} style={{ backgroundColor: c }} />)}
            </div>
          </>
        ) : (
          <>
            <input ref={input} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} aria-label="Choose photo or video" />
            {preview
              // eslint-disable-next-line @next/next/no-img-element
              ? <button onClick={() => input.current?.click()} className="block w-full">{file?.type.startsWith("video/")
                  ? <video src={preview} muted playsInline className="mx-auto max-h-72 rounded-2xl object-contain" />
                  : <img src={preview} alt="Preview" className="mx-auto max-h-72 rounded-2xl object-contain" />}</button>
              : <button onClick={() => input.current?.click()} className="flex h-56 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line text-ink-2 hover:bg-hover"><span className="flex gap-2"><ImageIcon className="h-9 w-9" /><VideoIcon className="h-9 w-9" /></span><span className="text-sm font-medium">Choose a photo or video (up to 25 MB)</span></button>}
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Add a caption (optional)" className="input mt-3" />
          </>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-red-500">{error}</p>}
        <p className="mt-3 text-center text-xs text-ink-3">Disappears after 24 hours. You choose who can see it in Settings → Privacy → Status privacy.</p>
      </div>
    </Modal>
  );
}
