"use client";
import { useEffect, useState } from "react";
import { Loader2, ShieldOff } from "lucide-react";
import { Avatar } from "./Avatar";
import { api } from "@/services/api";
import { useToast } from "@/hooks/useToast";
import type { BlockedUser } from "@/types";

/** Settings → Privacy → Blocked users. */
export function BlockedUsers() {
  const { toast } = useToast();
  const [rows, setRows] = useState<BlockedUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = () => api.blocks().then((r) => { setRows(r); setError(null); }).catch((e) => setError((e as Error).message));
  useEffect(() => { load(); }, []);

  const unblock = async (b: BlockedUser) => {
    setBusy(b.user.id);
    try { await api.unblockUser(b.user.id); setRows((r) => r?.filter((x) => x.user.id !== b.user.id) ?? null); toast({ kind: "success", title: `Unblocked ${b.user.display_name}` }); }
    catch (e) { toast({ kind: "error", title: "Couldn't unblock", body: (e as Error).message }); }
    finally { setBusy(null); }
  };

  return (
    <section aria-label="Blocked users">
      <p className="text-sm text-ink-2">Blocked people can&apos;t message or call you, and can&apos;t see your status. They are never told they were blocked.</p>
      {rows === null && !error && <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-signal" aria-label="Loading blocked users" /></div>}
      {error && <p role="alert" className="mt-3 text-sm text-red-500">{error} <button className="font-semibold underline" onClick={load}>Retry</button></p>}
      {rows && rows.length === 0 && <p className="mt-3 flex items-center gap-2 rounded-xl bg-hover px-4 py-3 text-sm text-ink-2"><ShieldOff className="h-4 w-4" />You haven&apos;t blocked anyone.</p>}
      {rows && rows.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
          {rows.map((b) => (
            <li key={b.user.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={b.user.display_name} url={b.user.avatar_url} color={b.user.avatar_color} size={40} />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{b.user.display_name}</p><p className="truncate text-xs text-ink-2">@{b.user.username}</p></div>
              <button className="btn-secondary shrink-0" disabled={busy === b.user.id} onClick={() => unblock(b)}>{busy === b.user.id && <Loader2 className="h-4 w-4 animate-spin" />}Unblock</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
