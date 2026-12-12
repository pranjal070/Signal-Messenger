"use client";
import { memo, useEffect, useState } from "react";
import { Timer, Ban, Copy, FileText, MoreHorizontal, Reply, SmilePlus, Trash2, Download, RotateCw } from "lucide-react";
import { Avatar } from "./Avatar";
import { Dropdown } from "./Dropdown";
import { QUICK_REACTIONS } from "./EmojiPicker";
import { StatusIcon } from "./StatusIcon";
import { assetUrl } from "@/services/api";
import { formatBytes, formatTime, timeLeft } from "@/services/format";
import { useToast } from "@/hooks/useToast";
import type { Conversation, Message } from "@/types";

const NAME_COLORS = ["#E5603B", "#9B59B6", "#1FA37A", "#D6336C", "#2C8DD6", "#C28A00", "#7048E8", "#0B8F8F"];
const nameColor = (id: number) => NAME_COLORS[id % NAME_COLORS.length];
const URL_RE = /(https?:\/\/[^\s<]+)/g;

function Linkified({ text, mine }: { text: string; mine: boolean }) {
  return (
    <>
      {text.split(URL_RE).map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer" className={`underline underline-offset-2 ${mine ? "text-white" : "text-signal"}`}>{part}</a>
        ) : <span key={i}>{part}</span>)}
    </>
  );
}

/** Small live countdown shown on messages that will disappear. */
function ExpiryBadge({ at }: { at: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const left = timeLeft(at);
  return <span className="flex items-center gap-0.5" title={`Disappears at ${formatTime(at)}`}><Timer className="h-3 w-3" />{left}</span>;
}

interface Props {
  msg: Message;
  conv: Conversation;
  meId: number;
  first: boolean;   // first in a cluster from the same sender
  last: boolean;    // last in a cluster (shows tail + avatar)
  onReply: (m: Message) => void;
  onDelete: (m: Message) => void;
  onReact: (m: Message, emoji: string) => void;
  onRetry: (m: Message) => void;
  onMediaLoad: () => void;
}

function MessageBubbleImpl({ msg, conv, meId, first, last, onReply, onDelete, onReact, onRetry, onMediaLoad }: Props) {
  const mine = msg.sender_id === meId;
  const isGroup = conv.type === "group";
  const { toast } = useToast();
  const [pickerOpen, setPickerOpen] = useState(false);
  const att = msg.attachments[0];
  const isImage = att?.content_type.startsWith("image/");
  const sender = conv.members.find((m) => m.user.id === msg.sender_id)?.user;

  const grouped = new Map<string, number[]>();
  msg.reactions.forEach((r) => grouped.set(r.emoji, [...(grouped.get(r.emoji) ?? []), r.user_id]));
  const nameOf = (id: number) => (id === meId ? "You" : conv.members.find((m) => m.user.id === id)?.user.display_name ?? "Someone");

  // Signal: 18px bubbles, no tail; neighbours from the same sender hug with a 4px corner on the joined side
  const radius = `rounded-[18px] ${mine ? `${first ? "" : "rounded-tr-[4px]"} ${last ? "" : "rounded-br-[4px]"}` : `${first ? "" : "rounded-tl-[4px]"} ${last ? "" : "rounded-bl-[4px]"}`}`;

  if (msg.is_deleted) {
    return (
      <div className={`flex ${mine ? "justify-end" : "justify-start"} ${isGroup && !mine ? "pl-9" : ""} ${first ? "mt-2" : "mt-0.5"}`}>
        <div className="flex items-center gap-2 rounded-2xl border border-line px-3.5 py-2 text-sm italic text-ink-3"><Ban className="h-3.5 w-3.5" />{mine ? "You deleted this message" : "This message was deleted"}</div>
      </div>
    );
  }

  const toolbar = (
    <div className={`flex shrink-0 items-center self-center opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100 ${pickerOpen ? "opacity-100" : ""}`}>
      <div className="relative">
        <button aria-label="React" title="React" onClick={() => setPickerOpen((o) => !o)} className="icon-btn h-8 w-8"><SmilePlus className="h-4 w-4" /></button>
        {pickerOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setPickerOpen(false)} />
            <div className={`absolute bottom-full z-40 mb-1 flex animate-pop gap-0.5 rounded-full border border-line bg-surface p-1 shadow-xl ${mine ? "right-0" : "left-0"}`}>
              {QUICK_REACTIONS.map((e) => (
                <button key={e} onClick={() => { onReact(msg, e); setPickerOpen(false); }} className="flex h-9 w-9 items-center justify-center rounded-full text-xl transition hover:scale-125 hover:bg-hover">{e}</button>
              ))}
            </div>
          </>
        )}
      </div>
      <button aria-label="Reply" title="Reply" onClick={() => onReply(msg)} className="icon-btn h-8 w-8"><Reply className="h-4 w-4" /></button>
      <Dropdown align={mine ? "right" : "left"} trigger={(_, t) => <button aria-label="More" title="More" onClick={t} className="icon-btn h-8 w-8"><MoreHorizontal className="h-4 w-4" /></button>}>
        {(close) => (
          <>
            {msg.body && <button className="menu-item" onClick={() => { navigator.clipboard?.writeText(msg.body); toast({ kind: "success", title: "Copied to clipboard" }); close(); }}><Copy className="h-4 w-4" />Copy text</button>}
            {att && <a className="menu-item" href={assetUrl(att.url) ?? "#"} download={att.filename} target="_blank" rel="noreferrer" onClick={close}><Download className="h-4 w-4" />Save attachment</a>}
            {mine && <button className="menu-item text-red-500" onClick={() => { onDelete(msg); close(); }}><Trash2 className="h-4 w-4" />Delete for everyone</button>}
          </>
        )}
      </Dropdown>
    </div>
  );

  return (
    <div className={`group/row flex items-end gap-2 ${mine ? "flex-row-reverse" : ""} ${first ? "mt-2" : "mt-0.5"} ${grouped.size ? "mb-3" : ""}`}>
      {isGroup && !mine && (
        <div className="w-7 shrink-0">{last && <Avatar name={msg.sender_name} url={sender?.avatar_url ?? msg.sender_avatar_url} color={msg.sender_color} size={28} />}</div>
      )}
      <div className={`flex min-w-0 max-w-[82%] items-center gap-1 sm:max-w-[70%] ${mine ? "flex-row-reverse" : ""}`}>
        <div className="relative min-w-0">
          <div className={`${radius} px-3.5 py-2 text-[15px] leading-snug ${mine ? "bg-bubble-out text-white" : "bg-bubble-in text-bubble-in-text"} ${msg.status === "failed" ? "opacity-80 ring-1 ring-red-400" : ""}`}>
            {isGroup && !mine && first && <p className="mb-0.5 text-[13px] font-semibold" style={{ color: nameColor(msg.sender_id) }}>{msg.sender_name}</p>}
            {msg.reply_to && (
              <div className={`mb-1.5 overflow-hidden rounded-lg border-l-4 px-2.5 py-1.5 text-[13px] ${mine ? "border-white/70 bg-white/15" : "border-signal bg-black/5 dark:bg-white/10"}`}>
                <p className="font-semibold">{msg.reply_to.sender_id === meId ? "You" : msg.reply_to.sender_name}</p>
                <p className="line-clamp-2 opacity-85">{msg.reply_to.is_deleted ? "Deleted message" : msg.reply_to.body || (msg.reply_to.has_attachment ? "Attachment" : "")}</p>
              </div>
            )}
            {att && isImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <a href={assetUrl(att.url) ?? "#"} target="_blank" rel="noreferrer"><img src={assetUrl(att.url) ?? ""} alt={att.filename} onLoad={onMediaLoad} className="mb-1 max-h-72 w-full rounded-xl object-cover" /></a>
            )}
            {att && !isImage && (
              <a href={assetUrl(att.url) ?? "#"} download={att.filename} target="_blank" rel="noreferrer"
                className={`mb-1 flex items-center gap-3 rounded-xl p-2.5 ${mine ? "bg-white/15" : "bg-black/5 dark:bg-white/10"}`}>
                <FileText className="h-8 w-8 shrink-0" />
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">{att.filename}</span><span className="text-xs opacity-80">{formatBytes(att.size)}</span></span>
              </a>
            )}
            {msg.body && <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]"><Linkified text={msg.body} mine={mine} /></p>}
            <div className={`mt-0.5 flex items-center justify-end gap-1 text-[11px] ${mine ? "text-white/80" : "text-ink-3"}`}>
              {msg.expires_at ? <ExpiryBadge at={msg.expires_at} />
                : msg.expires_in ? <span className="flex items-center gap-0.5" title="Starts counting down once it is read"><Timer className="h-3 w-3" /></span> : null}
              <span>{formatTime(msg.created_at)}</span>
              {mine && (msg.status === "failed"
                ? <button onClick={() => onRetry(msg)} className="flex items-center gap-1 font-semibold text-red-200 hover:underline"><RotateCw className="h-3 w-3" />Retry</button>
                : <StatusIcon status={msg.status} />)}
            </div>
          </div>
          {grouped.size > 0 && (
            <div className={`absolute -bottom-3.5 flex gap-1 ${mine ? "right-2" : "left-2"}`}>
              {[...grouped.entries()].map(([emoji, ids]) => (
                <button key={emoji} onClick={() => onReact(msg, emoji)} title={ids.map(nameOf).join(", ")}
                  className={`flex items-center gap-1 rounded-full border bg-surface px-1.5 py-0.5 text-xs shadow-sm transition hover:scale-105 ${ids.includes(meId) ? "border-signal" : "border-line"}`}>
                  <span>{emoji}</span>{ids.length > 1 && <span className="font-semibold text-ink-2">{ids.length}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
        {toolbar}
      </div>
    </div>
  );
}

export const MessageBubble = memo(MessageBubbleImpl);
