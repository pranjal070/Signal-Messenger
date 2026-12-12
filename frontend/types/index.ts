export type MessageStatus = "sending" | "failed" | "sent" | "delivered" | "read";

export interface User {
  id: number;
  username: string;
  email?: string;            // only present on your own profile
  email_verified?: boolean;
  phone: string | null;
  display_name: string;
  about: string;
  avatar_url: string | null;
  avatar_color: string;
  is_bot: boolean;
  is_online: boolean;
  last_seen: string | null;
}

export interface Contact {
  id: number;
  nickname: string | null;
  user: User;
}

export interface Attachment {
  id: number;
  filename: string;
  content_type: string;
  size: number;
  url: string;
}

export interface Reaction {
  user_id: number;
  emoji: string;
}

export interface ReplyPreview {
  id: number;
  sender_id: number;
  sender_name: string;
  body: string;
  is_deleted: boolean;
  has_attachment: boolean;
}

export interface Message {
  id: number; // negative for optimistic (not yet confirmed) messages
  conversation_id: number;
  sender_id: number;
  sender_name: string;
  sender_color: string;
  sender_avatar_url: string | null;
  body: string;
  is_deleted: boolean;
  is_system?: boolean;          // centred notice, e.g. "timer changed"
  expires_in?: number | null;   // seconds the chat timer gave this message; the clock starts when it is read
  expires_at?: string | null;   // set once a recipient has read it (then it counts down)
  created_at: string;
  client_id: string | null;
  reply_to: ReplyPreview | null;
  attachments: Attachment[];
  reactions: Reaction[];
  status: MessageStatus;
}

export interface Member {
  user: User;
  role: "admin" | "member";
  joined_at: string;
}

/** Only what the viewer may know: the requester always sees "pending" (never "deleted" or "blocked"). */
export interface MessageRequestState { id: number; status: "pending" | "dismissed"; incoming: boolean; sender_id: number }
export interface BlockedUser { user: User; blocked_at: string }
export type StatusPrivacyMode = "contacts" | "except" | "only" | "nobody";
export interface StatusPrivacy { mode: StatusPrivacyMode; except_ids: number[]; only_ids: number[]; contacts: User[] }

export interface Conversation {
  id: number;
  type: "direct" | "group";
  name: string | null;
  description: string | null;
  avatar_url: string | null;
  avatar_color: string;
  created_by: number | null;
  created_at: string;
  my_role: "admin" | "member";
  disappear_seconds: number;    // 0 = off
  request?: MessageRequestState | null;   // set while a first-contact request is undecided
  blocked_by_me?: boolean;      // I blocked the other person (direct chats)
  members: Member[];
  last_message: Message | null;
  unread_count: number;
}

export interface AuthResult {
  access_token: string;
  user: User;
}

/** Events pushed by the server over the WebSocket. */
export type ServerEvent =
  | { type: "ready"; online_user_ids: number[]; bot_ids: number[] }
  | { type: "pong" }
  | { type: "message.new"; message: Message }
  | { type: "message.status"; conversation_id: number; updates: { message_id: number; status: MessageStatus }[] }
  | { type: "message.deleted"; conversation_id: number; message_id: number }
  | { type: "message.expired"; conversation_id: number; message_ids: number[] }
  | { type: "message.expiry"; conversation_id: number; items: { id: number; expires_at: string }[] }
  | { type: "message.reaction"; conversation_id: number; message_id: number; reactions: Reaction[] }
  | { type: "typing"; conversation_id: number; user_id: number; is_typing: boolean }
  | { type: "presence"; user_id: number; is_online: boolean; last_seen: string | null }
  | { type: "user.updated"; user: User }
  | { type: "conversation.updated"; conversation_id: number }
  | { type: "conversation.removed"; conversation_id: number }
  | { type: "conversation.read"; conversation_id: number }
  | { type: "blocks.changed" };

export interface StatusItem {
  id: number; kind: "text" | "image" | "video"; body: string; bg_color: string; image_url: string | null; media_url: string | null;
  created_at: string; expires_at: string; viewed?: boolean; view_count?: number;
}
export interface StatusGroup { user: User; statuses: StatusItem[]; all_viewed: boolean; latest_at: string }
export interface StatusFeed { mine: StatusItem[]; others: StatusGroup[] }
export interface StatusViewer { user: User; viewed_at: string }
