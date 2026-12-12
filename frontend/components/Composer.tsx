"use client";
import { useEffect, useRef, useState } from "react";
import { Paperclip, Send, Smile, X, FileText } from "lucide-react";
import { EmojiPicker } from "./EmojiPicker";
import { useChat } from "@/hooks/useChat";
import { useToast } from "@/hooks/useToast";
import { formatBytes } from "@/services/format";
import type { Conversation, Message } from "@/types";

const MAX_MB = 10;

export function Composer({ conv, replyTo, clearReply }: { conv: Conversation; replyTo: Message | null; clearReply: () => void }) {
  const { sendMessage, sendTyping, me } = useChat();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout>>();

  // reset the draft when switching conversations; focus the box
  useEffect(() => { setText(""); setFile(null); setEmojiOpen(false); area.current?.focus(); }, [conv.id]);
  useEffect(() => { if (replyTo) area.current?.focus(); }, [replyTo]);
  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => { const el = area.current; if (el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 140) + "px"; } }, [text]);

  const typing = (on: boolean) => { sendTyping(conv.id, on); lastTyping.current = on ? Date.now() : 0; };
  const onChange = (v: string) => {
    setText(v.slice(0, 4000));
    if (v && Date.now() - lastTyping.current > 2500) typing(true);
    clearTimeout(stopTimer.current);
    stopTimer.current = setTimeout(() => lastTyping.current && typing(false), 3000);
  };

  const canSend = !!(text.trim() || file);
  const submit = () => {
    if (!canSend) return;
    clearTimeout(stopTimer.current);
    typing(false);
    sendMessage(conv.id, text, { replyTo, file });
    setText(""); setFile(null); clearReply(); setEmojiOpen(false);
    area.current?.focus();
  };

  const pick = (f?: File | null) => {
    if (!f) return;
    if (f.size > MAX_MB * 1024 * 1024) { toast({ kind: "error", title: "File too large", body: `Maximum size is ${MAX_MB} MB` }); return; }
    setFile(f);
    area.current?.focus();
  };

  return (
    <div className="border-t border-line bg-panel px-3 pb-3 pt-2 sm:px-5">
      {replyTo && (
        <div className="mb-2 flex animate-slideUp items-center gap-3 rounded-xl border-l-4 border-signal bg-hover px-3 py-2">
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-signal">Replying to {replyTo.sender_id === me.id ? "yourself" : replyTo.sender_name}</p>
            <p className="truncate text-ink-2">{replyTo.is_deleted ? "Deleted message" : replyTo.body || "Attachment"}</p>
          </div>
          <button aria-label="Cancel reply" onClick={clearReply} className="icon-btn h-8 w-8"><X className="h-4 w-4" /></button>
        </div>
      )}
      {file && (
        <div className="mb-2 flex animate-slideUp items-center gap-3 rounded-xl border border-line bg-hover p-2">
          {preview // eslint-disable-next-line @next/next/no-img-element
            ? <img src={preview} alt="" className="h-14 w-14 rounded-lg object-cover" />
            : <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-signal-soft text-signal"><FileText className="h-6 w-6" /></div>}
          <div className="min-w-0 flex-1 text-sm"><p className="truncate font-semibold">{file.name}</p><p className="text-ink-3">{formatBytes(file.size)}</p></div>
          <button aria-label="Remove attachment" onClick={() => setFile(null)} className="icon-btn h-8 w-8"><X className="h-4 w-4" /></button>
        </div>
      )}
      <div className="flex items-end gap-1.5">
        <div className="relative">
          <button aria-label="Emoji" title="Emoji" onClick={() => setEmojiOpen((o) => !o)} className={`icon-btn h-10 w-10 ${emojiOpen ? "bg-hover text-signal" : ""}`}><Smile className="h-6 w-6" /></button>
          {emojiOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setEmojiOpen(false)} />
              <div className="absolute bottom-full left-0 z-40 mb-2">
                <EmojiPicker onPick={(e) => {
                  const el = area.current;
                  const s = el?.selectionStart ?? text.length, en = el?.selectionEnd ?? text.length;
                  setText(text.slice(0, s) + e + text.slice(en));
                  requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(s + e.length, s + e.length); });
                }} />
              </div>
            </>
          )}
        </div>
        <button aria-label="Attach a file" title="Attach a file or image" onClick={() => fileInput.current?.click()} className="icon-btn h-10 w-10"><Paperclip className="h-5 w-5" /></button>
        <input ref={fileInput} type="file" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        <textarea ref={area} rows={1} value={text} placeholder="Send a message" aria-label="Message"
          onChange={(e) => onChange(e.target.value)} onBlur={() => lastTyping.current && typing(false)}
          onPaste={(e) => { const f = Array.from(e.clipboardData.files)[0]; if (f) { e.preventDefault(); pick(f); } }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
          className="max-h-36 min-h-[42px] flex-1 resize-none rounded-[22px] bg-hover px-4 py-2.5 text-[15px] outline-none placeholder:text-ink-3 focus:ring-1 focus:ring-signal/40" />
        <button aria-label="Send message" title="Send" disabled={!canSend} onClick={submit}
          className="flex h-10 shrink-0 items-center justify-center rounded-full bg-signal px-0 text-white transition-all hover:bg-signal-hover disabled:w-0 disabled:overflow-hidden disabled:opacity-0 w-10">
          <Send className="h-[18px] w-[18px]" />
        </button>
      </div>
    </div>
  );
}
