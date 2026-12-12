"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from "react";
import { api } from "@/services/api";
import { SignalSocket, type SocketStatus } from "@/services/socket";
import { convTitle, previewText } from "@/services/format";
import { useAuth } from "./useAuth";
import { useToast } from "./useToast";
import type { Conversation, Message, MessageStatus, Reaction, ServerEvent, User } from "@/types";

/** An incoming message request that the user has not accepted yet. */
const isRequest = (c: Conversation | undefined) => !!c?.request?.incoming && c.request.status === "pending";

// ------------------------------------------------------------------ state

interface Presence { is_online: boolean; last_seen: string | null }
interface State {
  convs: Record<number, Conversation>;
  messages: Record<number, Message[]>;
  hasMore: Record<number, boolean>;
  loaded: Record<number, boolean>;
  activeId: number | null;
  typing: Record<number, number[]>;
  presence: Record<number, Presence>;
  loading: boolean;
  loadingConv: number | null;
  error: string | null;
  socket: SocketStatus;
}

const initial: State = { convs: {}, messages: {}, hasMore: {}, loaded: {}, activeId: null, typing: {}, presence: {}, loading: true, loadingConv: null, error: null, socket: "connecting" };

type Action =
  | { t: "SET_CONVS"; convs: Conversation[] }
  | { t: "UPSERT_CONV"; conv: Conversation }
  | { t: "REMOVE_CONV"; id: number }
  | { t: "ACTIVE"; id: number | null }
  | { t: "LOADING_CONV"; id: number | null }
  | { t: "SET_MESSAGES"; id: number; messages: Message[]; hasMore: boolean }
  | { t: "PREPEND"; id: number; messages: Message[]; hasMore: boolean }
  | { t: "MERGE"; id: number; messages: Message[] }
  | { t: "ADD_MESSAGE"; message: Message; countUnread: boolean }
  | { t: "PATCH_MESSAGE"; id: number; clientId: string; patch: Partial<Message> }
  | { t: "STATUS"; id: number; updates: { message_id: number; status: MessageStatus }[] }
  | { t: "DELETED"; id: number; messageId: number }
  | { t: "EXPIRED"; id: number; ids: number[] }
  | { t: "EXPIRY"; id: number; items: { id: number; expires_at: string }[] }
  | { t: "REACTIONS"; id: number; messageId: number; reactions: Reaction[] }
  | { t: "TYPING"; id: number; userId: number; on: boolean }
  | { t: "PRESENCE"; userId: number; p: Presence }
  | { t: "PRESENCE_BULK"; online: number[] }
  | { t: "USER"; user: User }
  | { t: "READ_LOCAL"; id: number }
  | { t: "ERROR"; error: string | null }
  | { t: "SOCKET"; s: SocketStatus }
  | { t: "RESET" };

const RANK: Record<MessageStatus, number> = { failed: 0, sending: 0, sent: 1, delivered: 2, read: 3 };
const byTime = (a: Message, b: Message) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id - b.id);

function presenceFrom(convs: Conversation[], prev: Record<number, Presence>) {
  const next = { ...prev };
  for (const c of convs) for (const m of c.members) next[m.user.id] = { is_online: m.user.is_online, last_seen: m.user.last_seen };
  return next;
}

function mapMessages(state: State, id: number, fn: (m: Message) => Message): State {
  const list = state.messages[id];
  const conv = state.convs[id];
  return {
    ...state,
    messages: list ? { ...state.messages, [id]: list.map(fn) } : state.messages,
    convs: conv?.last_message ? { ...state.convs, [id]: { ...conv, last_message: fn(conv.last_message) } } : state.convs,
  };
}

function reducer(s: State, a: Action): State {
  switch (a.t) {
    case "SET_CONVS":
      return { ...s, convs: Object.fromEntries(a.convs.map((c) => [c.id, c])), presence: presenceFrom(a.convs, s.presence), loading: false, error: null };
    case "UPSERT_CONV":
      return { ...s, convs: { ...s.convs, [a.conv.id]: a.conv }, presence: presenceFrom([a.conv], s.presence) };
    case "REMOVE_CONV": {
      const { [a.id]: _c, ...convs } = s.convs;
      const { [a.id]: _m, ...messages } = s.messages;
      return { ...s, convs, messages, activeId: s.activeId === a.id ? null : s.activeId, loaded: { ...s.loaded, [a.id]: false } };
    }
    case "ACTIVE": return { ...s, activeId: a.id };
    case "LOADING_CONV": return { ...s, loadingConv: a.id };
    case "SET_MESSAGES": return { ...s, messages: { ...s.messages, [a.id]: a.messages }, hasMore: { ...s.hasMore, [a.id]: a.hasMore }, loaded: { ...s.loaded, [a.id]: true }, loadingConv: null };
    case "PREPEND": {
      const have = new Set((s.messages[a.id] ?? []).map((m) => m.id));
      return { ...s, messages: { ...s.messages, [a.id]: [...a.messages.filter((m) => !have.has(m.id)), ...(s.messages[a.id] ?? [])] }, hasMore: { ...s.hasMore, [a.id]: a.hasMore } };
    }
    case "MERGE": {
      const map = new Map<number, Message>();
      for (const m of s.messages[a.id] ?? []) map.set(m.id, m);
      for (const m of a.messages) map.set(m.id, m);
      return { ...s, messages: { ...s.messages, [a.id]: [...map.values()].sort(byTime) } };
    }
    case "ADD_MESSAGE": {
      const m = a.message, cid = m.conversation_id;
      let messages = s.messages;
      if (s.loaded[cid]) {
        const list = s.messages[cid] ?? [];
        const idx = list.findIndex((x) => x.id === m.id || (!!m.client_id && x.client_id === m.client_id));
        let next: Message[];
        if (idx >= 0) {
          const old = list[idx];
          // never let a late REST response downgrade a status already advanced by a socket event
          const keep = old.id === m.id && RANK[old.status] > RANK[m.status] ? old.status : m.status;
          next = list.map((x, i) => (i === idx ? { ...m, status: keep } : x));
        } else next = [...list, m].sort(byTime);
        messages = { ...s.messages, [cid]: next };
      }
      const conv = s.convs[cid];
      const convs = conv ? { ...s.convs, [cid]: { ...conv, last_message: m, unread_count: conv.unread_count + (a.countUnread ? 1 : 0) } } : s.convs;
      return { ...s, messages, convs };
    }
    case "PATCH_MESSAGE":
      return mapMessages(s, a.id, (m) => (m.client_id === a.clientId && m.id < 0 ? { ...m, ...a.patch } : m));
    case "STATUS": {
      const map = new Map(a.updates.map((u) => [u.message_id, u.status]));
      return mapMessages(s, a.id, (m) => (map.has(m.id) ? { ...m, status: map.get(m.id)! } : m));
    }
    case "DELETED":
      return mapMessages(s, a.id, (m) => (m.id === a.messageId ? { ...m, is_deleted: true, body: "", attachments: [], reactions: [] } : m));
    case "EXPIRY": {
      const at = new Map(a.items.map((i) => [i.id, i.expires_at]));
      const list = s.messages[a.id];
      if (!list) return s;
      const upd = (m: Message) => (at.has(m.id) ? { ...m, expires_at: at.get(m.id)! } : m);
      const conv = s.convs[a.id];
      return { ...s, messages: { ...s.messages, [a.id]: list.map(upd) },
        convs: conv?.last_message && at.has(conv.last_message.id) ? { ...s.convs, [a.id]: { ...conv, last_message: upd(conv.last_message) } } : s.convs };
    }
    case "EXPIRED": {
      const gone = new Set(a.ids);
      const list = s.messages[a.id]?.filter((m) => !gone.has(m.id));
      const conv = s.convs[a.id];
      let convs = s.convs;
      if (conv?.last_message && gone.has(conv.last_message.id)) {
        convs = { ...s.convs, [a.id]: { ...conv, last_message: list && list.length ? list[list.length - 1] : null } };
      }
      return { ...s, messages: list ? { ...s.messages, [a.id]: list } : s.messages, convs };
    }
    case "REACTIONS":
      return mapMessages(s, a.id, (m) => (m.id === a.messageId ? { ...m, reactions: a.reactions } : m));
    case "TYPING": {
      const cur = (s.typing[a.id] ?? []).filter((u) => u !== a.userId);
      return { ...s, typing: { ...s.typing, [a.id]: a.on ? [...cur, a.userId] : cur } };
    }
    case "PRESENCE": return { ...s, presence: { ...s.presence, [a.userId]: a.p } };
    case "PRESENCE_BULK": {
      const presence = { ...s.presence };
      for (const id of a.online) presence[id] = { is_online: true, last_seen: presence[id]?.last_seen ?? null };
      return { ...s, presence };
    }
    case "USER": {
      const convs = Object.fromEntries(Object.entries(s.convs).map(([k, c]) => [k, { ...c, members: c.members.map((m) => (m.user.id === a.user.id ? { ...m, user: a.user } : m)) }]));
      return { ...s, convs };
    }
    case "READ_LOCAL": {
      const c = s.convs[a.id];
      return c && c.unread_count ? { ...s, convs: { ...s.convs, [a.id]: { ...c, unread_count: 0 } } } : s;
    }
    case "ERROR": return { ...s, error: a.error, loading: false };
    case "SOCKET": return { ...s, socket: a.s };
    case "RESET": return initial;
  }
}

// ------------------------------------------------------------------ context

interface ChatCtx {
  state: State;
  me: User;
  conversations: Conversation[]; // chats (no undecided requests), sorted by latest activity
  requests: Conversation[];      // incoming message requests waiting for Accept / Block / Delete
  acceptRequest: (c: Conversation) => Promise<void>;
  deleteRequest: (c: Conversation) => Promise<void>;
  blockRequest: (c: Conversation) => Promise<void>;
  blockUser: (userId: number) => Promise<void>;
  unblockUser: (userId: number) => Promise<void>;
  active: Conversation | null;
  totalUnread: number;
  presenceOf: (u: User) => Presence;
  typingNames: (convId: number) => string[];
  openConversation: (id: number | null) => Promise<void>;
  startDirect: (userId: number) => Promise<void>;
  createGroup: (p: Parameters<typeof api.createGroup>[0]) => Promise<void>;
  refreshConversation: (id: number) => Promise<void>;
  replaceConversation: (c: Conversation) => void;
  leaveConversation: (id: number) => Promise<void>;
  loadMore: (id: number) => Promise<void>;
  sendMessage: (convId: number, body: string, opts?: { replyTo?: Message | null; file?: File | null }) => Promise<void>;
  retryMessage: (m: Message) => Promise<void>;
  deleteMessage: (m: Message) => Promise<void>;
  react: (m: Message, emoji: string) => Promise<void>;
  sendTyping: (convId: number, on: boolean) => void;
  reload: () => Promise<void>;
}
const Ctx = createContext<ChatCtx | null>(null);

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { user: me, token, signOut, setUser } = useAuth();
  const { toast, enabled: toastsOn } = useToast();
  const [state, dispatch] = useReducer(reducer, initial);
  const stateRef = useRef(state);
  stateRef.current = state;
  const toastsRef = useRef(toastsOn);
  toastsRef.current = toastsOn;
  const socketRef = useRef<SignalSocket | null>(null);
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pendingFiles = useRef(new Map<string, File>());
  const seq = useRef(0);
  const openRef = useRef<(id: number | null) => Promise<void>>(async () => {});

  const visible = () => typeof document !== "undefined" && document.visibilityState === "visible" && document.hasFocus();

  const markRead = useCallback(async (id: number) => {
    dispatch({ t: "READ_LOCAL", id });
    try { await api.markRead(id); } catch { /* receipt will be retried on next open */ }
  }, []);

  const fetchHistory = useCallback(async (id: number) => {
    dispatch({ t: "LOADING_CONV", id });
    try {
      const r = await api.history(id);
      dispatch({ t: "SET_MESSAGES", id, messages: r.messages, hasMore: r.has_more });
    } catch (e) {
      dispatch({ t: "LOADING_CONV", id: null });
      toast({ kind: "error", title: "Couldn't load messages", body: (e as Error).message });
    }
  }, [toast]);

  const openConversation = useCallback(async (id: number | null) => {
    dispatch({ t: "ACTIVE", id });
    if (id == null) return;
    const s = stateRef.current;
    if (!s.loaded[id]) await fetchHistory(id);
    const c = stateRef.current.convs[id];
    if ((c?.unread_count ?? 0) > 0 && !isRequest(c)) markRead(id);  // no read receipts to an undecided requester
  }, [fetchHistory, markRead]);
  openRef.current = openConversation;

  const reload = useCallback(async () => {
    try {
      const convs = await api.conversations();
      dispatch({ t: "SET_CONVS", convs });
      const active = stateRef.current.activeId;
      if (active && convs.some((c) => c.id === active)) {
        const r = await api.history(active);
        dispatch({ t: "MERGE", id: active, messages: r.messages });
      }
    } catch (e) {
      dispatch({ t: "ERROR", error: (e as Error).message });
    }
  }, []);

  // ---------------------------------------------------------------- socket events
  const handleEvent = useCallback(async (ev: ServerEvent) => {
    const myId = me!.id;
    switch (ev.type) {
      case "ready":
        dispatch({ t: "PRESENCE_BULK", online: [...ev.online_user_ids, ...ev.bot_ids] });
        break;
      case "message.new": {
        const m = ev.message;
        const s = stateRef.current;
        const mine = m.sender_id === myId;
        let conv = s.convs[m.conversation_id];
        if (!conv) {
          try { conv = await api.conversation(m.conversation_id); dispatch({ t: "UPSERT_CONV", conv }); } catch { return; }
          dispatch({ t: "ADD_MESSAGE", message: m, countUnread: false });
        } else {
          const watching = stateRef.current.activeId === m.conversation_id && visible();
          dispatch({ t: "ADD_MESSAGE", message: m, countUnread: !mine && !watching });
          if (!mine && watching) markRead(m.conversation_id);
        }
        if (!mine) {
          dispatch({ t: "TYPING", id: m.conversation_id, userId: m.sender_id, on: false });
          const watching = stateRef.current.activeId === m.conversation_id && visible();
          if (!watching && toastsRef.current) {
            toast({ kind: "message", title: isRequest(conv) ? `Message request · ${convTitle(conv, myId)}` : convTitle(conv, myId), body: previewText(m, myId, conv.type === "group"), onClick: () => openRef.current(m.conversation_id) });
          }
        }
        break;
      }
      case "message.status": dispatch({ t: "STATUS", id: ev.conversation_id, updates: ev.updates }); break;
      case "message.deleted": dispatch({ t: "DELETED", id: ev.conversation_id, messageId: ev.message_id }); break;
      case "message.expiry": dispatch({ t: "EXPIRY", id: ev.conversation_id, items: ev.items }); break;
      case "message.expired":
        dispatch({ t: "EXPIRED", id: ev.conversation_id, ids: ev.message_ids });
        try { dispatch({ t: "UPSERT_CONV", conv: await api.conversation(ev.conversation_id) }); } catch { /* chat may be gone */ }
        break;
      case "message.reaction": dispatch({ t: "REACTIONS", id: ev.conversation_id, messageId: ev.message_id, reactions: ev.reactions }); break;
      case "typing": {
        if (ev.user_id === myId) break;
        const key = `${ev.conversation_id}:${ev.user_id}`;
        clearTimeout(typingTimers.current.get(key));
        dispatch({ t: "TYPING", id: ev.conversation_id, userId: ev.user_id, on: ev.is_typing });
        if (ev.is_typing) typingTimers.current.set(key, setTimeout(() => dispatch({ t: "TYPING", id: ev.conversation_id, userId: ev.user_id, on: false }), 5000));
        break;
      }
      case "presence": dispatch({ t: "PRESENCE", userId: ev.user_id, p: { is_online: ev.is_online, last_seen: ev.last_seen } }); break;
      case "user.updated":
        dispatch({ t: "USER", user: ev.user });
        if (ev.user.id === myId) setUser({ ...me!, ...ev.user });
        break;
      case "conversation.updated":
        try {
          const conv = await api.conversation(ev.conversation_id);
          dispatch({ t: "UPSERT_CONV", conv });
        } catch { dispatch({ t: "REMOVE_CONV", id: ev.conversation_id }); }
        break;
      case "conversation.removed":
        dispatch({ t: "REMOVE_CONV", id: ev.conversation_id });
        break;
      case "conversation.read": dispatch({ t: "READ_LOCAL", id: ev.conversation_id }); break;
      case "blocks.changed": reload(); break;
    }
  }, [me, markRead, toast, setUser, reload]);

  const handleRef = useRef(handleEvent);
  handleRef.current = handleEvent;

  // initial load + socket lifecycle
  useEffect(() => {
    if (!token || !me) return;
    reload();
    const sock = new SignalSocket(token, {
      onEvent: (e) => handleRef.current(e),
      onStatus: (s) => dispatch({ t: "SOCKET", s }),
      onOpen: (isReconnect) => { if (isReconnect) reload(); },
      onAuthError: () => signOut(),
    });
    socketRef.current = sock;
    sock.connect();
    return () => { sock.close(); socketRef.current = null; dispatch({ t: "RESET" }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, me?.id]);

  // backstop for the server's live "message.expired" push: drop messages whose timer ran out (3 s grace for clock skew)
  useEffect(() => {
    const t = setInterval(() => {
      const cutoff = Date.now() - 3000;
      for (const [cid, list] of Object.entries(stateRef.current.messages)) {
        const ids = list.filter((m) => m.expires_at && new Date(m.expires_at).getTime() < cutoff).map((m) => m.id);
        if (ids.length) dispatch({ t: "EXPIRED", id: Number(cid), ids });
      }
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // mark the open conversation read when the window regains focus
  useEffect(() => {
    const onFocus = () => {
      const id = stateRef.current.activeId;
      if (id && (stateRef.current.convs[id]?.unread_count ?? 0) > 0 && !isRequest(stateRef.current.convs[id])) markRead(id);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => { window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onFocus); };
  }, [markRead]);

  const requests = useMemo(
    () => Object.values(state.convs).filter(isRequest).sort((a, b) => (b.last_message?.created_at ?? b.created_at).localeCompare(a.last_message?.created_at ?? a.created_at)),
    [state.convs],
  );
  const conversations = useMemo(
    () => Object.values(state.convs).filter((c) => !isRequest(c)).sort((a, b) => (b.last_message?.created_at ?? b.created_at).localeCompare(a.last_message?.created_at ?? a.created_at)),
    [state.convs],
  );
  const totalUnread = useMemo(() => conversations.reduce((n, c) => n + c.unread_count, 0), [conversations]);
  useEffect(() => { document.title = totalUnread ? `(${totalUnread}) Signal` : "Signal"; }, [totalUnread]);

  // ---------------------------------------------------------------- actions
  const sendMessage: ChatCtx["sendMessage"] = useCallback(async (convId, body, opts = {}) => {
    const clientId = `${Date.now()}-${++seq.current}-${Math.random().toString(36).slice(2, 8)}`;
    const { replyTo, file } = opts;
    const optimistic: Message = {
      id: -Date.now() - seq.current, conversation_id: convId, sender_id: me!.id, sender_name: me!.display_name, sender_color: me!.avatar_color,
      sender_avatar_url: me!.avatar_url, body: body.trim(), is_deleted: false, created_at: new Date().toISOString(), client_id: clientId,
      reply_to: replyTo ? { id: replyTo.id, sender_id: replyTo.sender_id, sender_name: replyTo.sender_name, body: replyTo.body.slice(0, 160), is_deleted: replyTo.is_deleted, has_attachment: (replyTo.attachments?.length ?? 0) > 0 } : null,
      attachments: file ? [{ id: 0, filename: file.name, content_type: file.type, size: file.size, url: URL.createObjectURL(file) }] : [],
      reactions: [], status: "sending",
    };
    if (file) pendingFiles.current.set(clientId, file);
    dispatch({ t: "ADD_MESSAGE", message: optimistic, countUnread: false });
    try {
      const att = file ? await api.upload(file) : null;
      const saved = await api.send(convId, { body: optimistic.body, reply_to_id: replyTo?.id ?? null, attachment_id: att?.id ?? null, client_id: clientId });
      pendingFiles.current.delete(clientId);
      dispatch({ t: "ADD_MESSAGE", message: saved, countUnread: false });
      // The first message of a new direct chat may have opened a request on the server: pick up its state.
      const known = stateRef.current.convs[convId];
      if (known && known.type === "direct" && !known.request) api.conversation(convId).then((c) => dispatch({ t: "UPSERT_CONV", conv: c })).catch(() => {});
    } catch (e) {
      dispatch({ t: "PATCH_MESSAGE", id: convId, clientId, patch: { status: "failed" } });
      toast({ kind: "error", title: "Message not sent", body: (e as Error).message });
    }
  }, [me, toast]);

  const retryMessage: ChatCtx["retryMessage"] = useCallback(async (m) => {
    const file = m.client_id ? pendingFiles.current.get(m.client_id) : undefined;
    dispatch({ t: "DELETED", id: m.conversation_id, messageId: m.id }); // remove the failed bubble, then resend
    const replyTo = m.reply_to ? ({ ...m.reply_to, attachments: [] } as unknown as Message) : null;
    await sendMessage(m.conversation_id, m.body, { replyTo, file });
  }, [sendMessage]);

  const value = useMemo<ChatCtx | null>(() => {
    if (!me) return null;
    return {
      state, me, conversations, active: state.activeId ? state.convs[state.activeId] ?? null : null, totalUnread,
      presenceOf: (u) => (u.is_bot ? { is_online: true, last_seen: null } : state.presence[u.id] ?? { is_online: u.is_online, last_seen: u.last_seen }),
      typingNames: (convId) => {
        const conv = state.convs[convId];
        return (state.typing[convId] ?? []).map((id) => conv?.members.find((m) => m.user.id === id)?.user.display_name.split(" ")[0] ?? "Someone");
      },
      openConversation, sendMessage, retryMessage, reload, requests,
      acceptRequest: async (c) => {
        try { dispatch({ t: "UPSERT_CONV", conv: await api.acceptRequest(c.request!.id) }); toast({ kind: "success", title: "Request accepted", body: "You can now chat." }); }
        catch (e) { toast({ kind: "error", title: "Couldn't accept", body: (e as Error).message }); }
      },
      deleteRequest: async (c) => {
        try { await api.deleteRequest(c.request!.id); dispatch({ t: "REMOVE_CONV", id: c.id }); toast({ kind: "success", title: "Request deleted" }); }
        catch (e) { toast({ kind: "error", title: "Couldn't delete", body: (e as Error).message }); }
      },
      blockRequest: async (c) => {
        try { await api.blockFromRequest(c.request!.id); dispatch({ t: "REMOVE_CONV", id: c.id }); toast({ kind: "success", title: "Blocked", body: "They won't be able to message you." }); }
        catch (e) { toast({ kind: "error", title: "Couldn't block", body: (e as Error).message }); }
      },
      blockUser: async (userId) => {
        try { await api.blockUser(userId); await reload(); toast({ kind: "success", title: "Blocked" }); }
        catch (e) { toast({ kind: "error", title: "Couldn't block", body: (e as Error).message }); }
      },
      unblockUser: async (userId) => {
        try { await api.unblockUser(userId); await reload(); toast({ kind: "success", title: "Unblocked" }); }
        catch (e) { toast({ kind: "error", title: "Couldn't unblock", body: (e as Error).message }); }
      },
      startDirect: async (userId) => {
        try {
          const conv = await api.startDirect(userId);
          dispatch({ t: "UPSERT_CONV", conv });
          await openConversation(conv.id);
        } catch (e) { toast({ kind: "error", title: "Couldn't start chat", body: (e as Error).message }); }
      },
      createGroup: async (p) => {
        const conv = await api.createGroup(p);
        dispatch({ t: "UPSERT_CONV", conv });
        await openConversation(conv.id);
        toast({ kind: "success", title: "Group created", body: conv.name ?? "" });
      },
      refreshConversation: async (id) => dispatch({ t: "UPSERT_CONV", conv: await api.conversation(id) }),
      replaceConversation: (conv) => dispatch({ t: "UPSERT_CONV", conv }),
      leaveConversation: async (id) => {
        await api.removeMember(id, me.id);
        dispatch({ t: "REMOVE_CONV", id });
      },
      loadMore: async (id) => {
        const first = (stateRef.current.messages[id] ?? []).find((m) => m.id > 0);
        if (!first || !stateRef.current.hasMore[id]) return;
        const r = await api.history(id, first.id);
        dispatch({ t: "PREPEND", id, messages: r.messages, hasMore: r.has_more });
      },
      deleteMessage: async (m) => {
        if (m.id < 0) { dispatch({ t: "DELETED", id: m.conversation_id, messageId: m.id }); return; }
        try { await api.deleteMessage(m.id); dispatch({ t: "DELETED", id: m.conversation_id, messageId: m.id }); }
        catch (e) { toast({ kind: "error", title: "Couldn't delete message", body: (e as Error).message }); }
      },
      react: async (m, emoji) => {
        if (m.id < 0) return;
        try { const r = await api.react(m.id, emoji); dispatch({ t: "REACTIONS", id: m.conversation_id, messageId: m.id, reactions: r.reactions }); }
        catch (e) { toast({ kind: "error", title: "Couldn't react", body: (e as Error).message }); }
      },
      sendTyping: (convId, on) => socketRef.current?.send({ type: "typing", conversation_id: convId, is_typing: on }),
    };
  }, [state, me, conversations, requests, totalUnread, openConversation, sendMessage, retryMessage, reload, toast]);

  if (!value) return null;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useChat = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useChat outside provider");
  return c;
};
