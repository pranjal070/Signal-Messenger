"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, tokenStore } from "@/services/api";
import type { User } from "@/types";

interface AuthCtx {
  user: User | null;
  token: string | null;
  loading: boolean;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
  setUser: (u: User) => void;
}
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Persistent login: restore the session from the stored JWT on first load.
  useEffect(() => {
    const t = tokenStore.get();
    if (!t) { setLoading(false); return; }
    api.me(t).then((u) => { setUser(u); setToken(t); })
      .catch((e) => { if (e?.status === 401) { tokenStore.clear(); sessionStorage.setItem("signal_expired", "1"); } })
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback((t: string, u: User) => { tokenStore.set(t); setToken(t); setUser(u); }, []);
  const signOut = useCallback(() => {
    const t = tokenStore.get();
    tokenStore.clear(); setToken(null); setUser(null);   // clear credentials immediately
    if (t) api.logout(t).catch(() => {});                  // and revoke the token server-side (best effort)
  }, []);

  return <Ctx.Provider value={{ user, token, loading, signIn, signOut, setUser }}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside provider");
  return c;
};

/** Protected-route guard: redirects to /login when there is no valid session. */
export function useRequireAuth() {
  const auth = useAuth();
  const router = useRouter();
  useEffect(() => { if (!auth.loading && !auth.user) router.replace("/login"); }, [auth.loading, auth.user, router]);
  return auth;
}
