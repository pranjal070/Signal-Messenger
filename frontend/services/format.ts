import type { Conversation, Message, User } from "@/types";

export const parse = (iso: string) => new Date(iso);
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const daysAgo = (d: Date) => Math.floor((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / 86400000);
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const formatTime = (iso: string) => parse(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Timestamp shown in the conversation list. */
export function formatListTime(iso: string): string {
  const d = parse(iso);
  const n = daysAgo(d);
  if (n <= 0) return formatTime(iso);
  if (n === 1) return "Yesterday";
  if (n < 7) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
}

/** Day separator label inside a chat. */
export function formatDayLabel(iso: string): string {
  const d = parse(iso);
  const n = daysAgo(d);
  if (n <= 0) return "Today";
  if (n === 1) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
}

export const isSameDay = (a: string, b: string) => sameDay(parse(a), parse(b));

export function formatLastSeen(iso: string | null): string {
  if (!iso) return "offline";
  const d = parse(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "last seen just now";
  if (mins < 60) return `last seen ${mins} min ago`;
  const n = daysAgo(d);
  if (n <= 0) return `last seen today at ${formatTime(iso)}`;
  if (n === 1) return `last seen yesterday at ${formatTime(iso)}`;
  return `last seen ${d.toLocaleDateString([], { month: "short", day: "numeric" })}`;
}

export const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0]?.toUpperCase()).join("") || "?";

export function otherMember(conv: Conversation, meId: number): User | undefined {
  return conv.members.find((m) => m.user.id !== meId)?.user;
}

export const convTitle = (conv: Conversation, meId: number) =>
  conv.type === "group" ? conv.name ?? "Group" : otherMember(conv, meId)?.display_name ?? "Unknown";

export function previewText(msg: Message | null, meId: number, isGroup: boolean): string {
  if (!msg) return "No messages yet";
  const who = msg.sender_id === meId ? "You: " : isGroup ? `${msg.sender_name.split(" ")[0]}: ` : "";
  if (msg.is_system) return msg.body;
  if (msg.is_deleted) return msg.sender_id === meId ? "You deleted this message" : "This message was deleted";
  const att = msg.attachments[0];
  const body = msg.body || (att ? (att.content_type.startsWith("image/") ? "📷 Photo" : `📎 ${att.filename}`) : "");
  return who + body;
}

/** "Just now", "12 minutes ago", "Today, 5:37 AM" or "Yesterday, 5:37 AM" for status timestamps. */
export function statusTime(iso: string): string {
  const d = new Date(iso), mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return new Date().toDateString() === d.toDateString() ? `Today, ${t}` : `Yesterday, ${t}`;
}

/** Timer choices for disappearing messages (must match the backend's allowed values). */
export const DISAPPEAR_OPTIONS: { seconds: number; label: string }[] = [
  { seconds: 0, label: "Off" }, { seconds: 30, label: "30 seconds" }, { seconds: 300, label: "5 minutes" },
  { seconds: 3600, label: "1 hour" }, { seconds: 86400, label: "1 day" }, { seconds: 604800, label: "1 week" },
];
export const disappearLabel = (s: number) => DISAPPEAR_OPTIONS.find((o) => o.seconds === s)?.label ?? `${s} seconds`;

/** Compact time left until `iso`: "42s", "5m", "3h", "2d". Empty once expired. */
export function timeLeft(iso: string, now = Date.now()): string {
  const s = Math.ceil((new Date(iso).getTime() - now) / 1000);
  if (s <= 0) return "";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.ceil(s / 60)}m`;
  if (s < 86400) return `${Math.ceil(s / 3600)}h`;
  return `${Math.ceil(s / 86400)}d`;
}

/** "Expires in 23h 10m" style label for a status. */
export function expiresLabel(iso: string, now = Date.now()): string {
  const mins = Math.floor((new Date(iso).getTime() - now) / 60000);
  if (mins <= 0) return "Expiring now";
  if (mins < 60) return `Expires in ${mins}m`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return `Expires in ${h}h${m ? ` ${m}m` : ""}`;
}
