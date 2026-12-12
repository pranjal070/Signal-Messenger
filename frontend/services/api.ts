export interface OtpSent { message: string; email: string; expires_in: number; resend_in: number }
import type { AuthResult, BlockedUser, Contact, StatusPrivacy, StatusPrivacyMode, Conversation, Message, Attachment, Reaction, User, StatusFeed, StatusItem, StatusViewer } from "@/types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
export const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? API_URL.replace(/^http/, "ws") + "/ws";
const TOKEN_KEY = "signal_token";

export const tokenStore = {
  get: (): string | null => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Resolve a server-relative file path (/uploads/x.png) to a full URL. */
export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return /^(https?:|blob:)/.test(path) ? path : `${API_URL}${path}`;
}

async function request<T>(path: string, init: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(init.headers);
  const t = token ?? tokenStore.get();
  if (t) headers.set("Authorization", `Bearer ${t}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "Can't reach the server. Is the backend running?");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (res.status === 401 && token === undefined && t && !path.startsWith("/auth/")) {
    // stored session is expired / revoked: clear credentials and send the user to the login page
    tokenStore.clear();
    if (typeof window !== "undefined" && window.location.pathname !== "/login") window.location.assign("/login?expired=1");
  }
  if (!res.ok) {
    let msg = "Something went wrong";
    if (data?.detail) {
      msg = typeof data.detail === "string" ? data.detail : data.detail.map((d: { msg: string }) => d.msg.replace(/^Value error, /, "")).join(". ");
    }
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

const json = (body: unknown) => JSON.stringify(body);

/** Status photos/videos are private: they are fetched with the login token (an <img src> cannot send one). */
export async function fetchStatusMedia(path: string): Promise<Blob> {
  const t = tokenStore.get();
  const res = await fetch(`${API_URL}/api${path}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
  if (!res.ok) throw new ApiError(res.status, "This status is no longer available");
  return res.blob();
}

export const api = {
  // auth — email OTP + password
  registerRequestOtp: (email: string) => request<OtpSent>("/auth/register/request-otp", { method: "POST", body: json({ email }) }),
  registerVerifyOtp: (email: string, otp: string) => request<{ signup_token: string }>("/auth/register/verify-otp", { method: "POST", body: json({ email, otp }) }),
  register: (p: { signup_token: string; display_name: string; password: string; username?: string; avatar_url?: string | null; avatar_color?: string }) =>
    request<AuthResult>("/auth/register", { method: "POST", body: json(p) }),
  login: (email: string, password: string) => request<AuthResult>("/auth/login", { method: "POST", body: json({ email, password }) }),
  forgotPassword: (email: string) => request<OtpSent>("/auth/forgot-password", { method: "POST", body: json({ email }) }),
  forgotVerifyOtp: (email: string, otp: string) => request<{ reset_token: string }>("/auth/forgot-password/verify-otp", { method: "POST", body: json({ email, otp }) }),
  resetPassword: (reset_token: string, new_password: string) => request<{ ok: boolean }>("/auth/reset-password", { method: "POST", body: json({ reset_token, new_password }) }),
  resendOtp: (email: string, purpose: "register" | "reset") => request<OtpSent>("/auth/resend-otp", { method: "POST", body: json({ email, purpose }) }),
  logout: (token: string) => request<{ ok: boolean }>("/auth/logout", { method: "POST" }, token),
  // users
  me: (token?: string) => request<User>("/users/me", {}, token),
  updateMe: (p: { display_name?: string; about?: string; avatar_url?: string; avatar_color?: string; remove_avatar?: boolean }) =>
    request<User>("/users/me", { method: "PATCH", body: json(p) }),
  searchUsers: (q: string) => request<(User & { is_contact: boolean })[]>(`/users/search?q=${encodeURIComponent(q)}`),
  // contacts
  contacts: (q?: string) => request<Contact[]>(`/contacts${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  addContact: (p: { user_id?: number; identifier?: string }) => request<Contact>("/contacts", { method: "POST", body: json(p) }),
  removeContact: (id: number) => request<void>(`/contacts/${id}`, { method: "DELETE" }),
  // conversations
  conversations: () => request<Conversation[]>("/conversations"),
  conversation: (id: number) => request<Conversation>(`/conversations/${id}`),
  startDirect: (user_id: number) => request<Conversation>("/conversations/direct", { method: "POST", body: json({ user_id }) }),
  createGroup: (p: { name: string; member_ids: number[]; description?: string; avatar_url?: string | null; avatar_color?: string }) =>
    request<Conversation>("/conversations/group", { method: "POST", body: json(p) }),
  updateGroup: (id: number, p: { name?: string; description?: string; avatar_url?: string; avatar_color?: string }) =>
    request<Conversation>(`/conversations/${id}`, { method: "PATCH", body: json(p) }),
  addMembers: (id: number, user_ids: number[]) => request<Conversation>(`/conversations/${id}/members`, { method: "POST", body: json({ user_ids }) }),
  removeMember: (id: number, userId: number) => request<{ ok: boolean }>(`/conversations/${id}/members/${userId}`, { method: "DELETE" }),
  setRole: (id: number, userId: number, role: "admin" | "member") =>
    request<Conversation>(`/conversations/${id}/members/${userId}`, { method: "PATCH", body: json({ role }) }),
  // messages
  history: (id: number, beforeId?: number) =>
    request<{ messages: Message[]; has_more: boolean }>(`/conversations/${id}/messages?limit=40${beforeId ? `&before_id=${beforeId}` : ""}`),
  send: (id: number, p: { body: string; reply_to_id?: number | null; attachment_id?: number | null; client_id?: string }) =>
    request<Message>(`/conversations/${id}/messages`, { method: "POST", body: json(p) }),
  markRead: (id: number) => request<{ marked: number }>(`/conversations/${id}/read`, { method: "POST" }),
  deleteMessage: (id: number) => request<{ ok: boolean }>(`/messages/${id}`, { method: "DELETE" }),
  react: (id: number, emoji: string) => request<{ reactions: Reaction[] }>(`/messages/${id}/reaction`, { method: "PUT", body: json({ emoji }) }),
  // files
  upload: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<Attachment>("/attachments", { method: "POST", body: fd });
  },
  setDisappearing: (id: number, seconds: number) => request<Conversation>(`/conversations/${id}/disappearing`, { method: "PUT", body: json({ seconds }) }),
  statusFeed: () => request<StatusFeed>("/status"),
  createStatus: (p: { kind: "text" | "image" | "video"; body: string; bg_color: string; media?: string | null }) => request<StatusItem>("/status", { method: "POST", body: json(p) }),
  uploadStatusMedia: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<{ media: string; kind: "image" | "video" }>("/status/media", { method: "POST", body: fd });
  },
  statusPrivacy: () => request<StatusPrivacy>("/status/privacy"),
  saveStatusPrivacy: (p: { mode: StatusPrivacyMode; except_ids: number[]; only_ids: number[] }) => request<StatusPrivacy>("/status/privacy", { method: "PUT", body: json(p) }),
  // message requests + blocking
  acceptRequest: (id: number) => request<Conversation>(`/requests/${id}/accept`, { method: "POST" }),
  deleteRequest: (id: number) => request<{ ok: boolean }>(`/requests/${id}`, { method: "DELETE" }),
  blockFromRequest: (id: number) => request<{ ok: boolean }>(`/requests/${id}/block`, { method: "POST" }),
  blocks: () => request<BlockedUser[]>("/blocks"),
  blockUser: (user_id: number) => request<{ ok: boolean }>("/blocks", { method: "POST", body: json({ user_id }) }),
  unblockUser: (user_id: number) => request<{ ok: boolean }>(`/blocks/${user_id}`, { method: "DELETE" }),
  viewStatus: (id: number) => request<{ ok: boolean }>(`/status/${id}/view`, { method: "POST" }),
  statusViews: (id: number) => request<StatusViewer[]>(`/status/${id}/views`),
  deleteStatus: (id: number) => request<{ ok: boolean }>(`/status/${id}`, { method: "DELETE" }),
  uploadAvatar: (file: File, token?: string) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<{ url: string }>("/uploads/avatar", { method: "POST", body: fd }, token);
  },
};
