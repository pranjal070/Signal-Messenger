"use client";
import { useState } from "react";
import { Camera, Pencil, Plus } from "lucide-react";
import { Avatar } from "./Avatar";
import { StatusComposer } from "./StatusComposer";
import { StatusRing } from "./StatusRing";
import { StatusViewer } from "./StatusViewer";
import { useChat } from "@/hooks/useChat";
import { statusTime } from "@/services/format";
import type { StatusFeed, StatusGroup } from "@/types";

/** WhatsApp-style "Updates" tab: my status, recent and viewed updates, text/photo composer. */
export function StatusTab({ feed, reload }: { feed: StatusFeed; reload: () => void }) {
  const { me } = useChat();
  const [composer, setComposer] = useState<null | "text" | "image">(null);
  const [view, setView] = useState<{ groups: (StatusGroup & { mine?: boolean })[]; start: number } | null>(null);

  const mineGroup: StatusGroup | null = feed.mine.length ? { user: me, statuses: feed.mine, all_viewed: true, latest_at: feed.mine[feed.mine.length - 1].created_at } : null;
  const recent = feed.others.filter((g) => !g.all_viewed), viewed = feed.others.filter((g) => g.all_viewed);
  const openGroup = (g: StatusGroup) => {
    const list = [...recent, ...viewed];
    // a copy so deleting from the viewer doesn't mutate state
    setView({ groups: list.map((x) => ({ ...x, statuses: [...x.statuses] })), start: list.indexOf(g) });
  };
  const row = (g: StatusGroup) => (
    <button key={g.user.id} onClick={() => openGroup(g)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-hover">
      <StatusRing user={g.user} count={g.statuses.length} seen={g.all_viewed} />
      <div className="min-w-0"><p className="truncate text-[15px] font-semibold">{g.user.display_name}</p><p className="text-sm text-ink-2">{statusTime(g.latest_at)}</p></div>
    </button>
  );

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-sidebar">
      <h1 className="px-5 pb-2 pt-4 text-2xl font-bold">Updates</h1>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-24">
        <p className="px-3 pb-1 pt-2 text-sm font-semibold text-ink-2">Status</p>
        <div className="flex items-center gap-1 rounded-xl hover:bg-hover">
          <button onClick={() => mineGroup ? setView({ groups: [{ ...mineGroup, statuses: [...mineGroup.statuses], mine: true }], start: 0 }) : setComposer("text")} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left">
            <div className="relative">
              <StatusRing user={me} count={feed.mine.length} seen={false} />
              {!feed.mine.length && <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-signal text-white ring-2 ring-sidebar"><Plus className="h-3.5 w-3.5" /></span>}
            </div>
            <div className="min-w-0"><p className="text-[15px] font-semibold">My status</p><p className="truncate text-sm text-ink-2">{mineGroup ? `${feed.mine.length} update${feed.mine.length > 1 ? "s" : ""} · ${statusTime(mineGroup.latest_at)}` : "Tap to add status update"}</p></div>
          </button>
          {mineGroup && <button aria-label="Add status" onClick={() => setComposer("text")} className="icon-btn mr-2"><Plus className="h-5 w-5" /></button>}
        </div>

        {recent.length > 0 && <><p className="px-3 pb-1 pt-4 text-sm font-semibold text-ink-2">Recent updates</p>{recent.map(row)}</>}
        {viewed.length > 0 && <><p className="px-3 pb-1 pt-4 text-sm font-semibold text-ink-2">Viewed updates</p>{viewed.map(row)}</>}
        {!feed.others.length && (
          <div className="flex flex-col items-center px-8 py-12 text-center">
            <p className="text-sm font-semibold">No updates yet</p>
            <p className="mt-1 text-xs text-ink-2">Status updates from people you chat with show up here and disappear after 24 hours.</p>
          </div>
        )}
      </div>

      <div className="absolute bottom-5 right-4 flex flex-col items-center gap-3">
        <button aria-label="Text status" title="Text status" onClick={() => setComposer("text")} className="flex h-11 w-11 items-center justify-center rounded-full bg-hover text-ink shadow-md hover:bg-line"><Pencil className="h-5 w-5" /></button>
        <button aria-label="Photo status" title="Photo status" onClick={() => setComposer("image")} className="flex h-14 w-14 items-center justify-center rounded-2xl bg-signal text-white shadow-lg hover:bg-signal-hover"><Camera className="h-6 w-6" /></button>
      </div>

      {composer && <StatusComposer initial={composer} onClose={() => setComposer(null)} onPosted={reload} />}
      {view && <StatusViewer groups={view.groups} start={view.start} meId={me.id} onClose={() => setView(null)} onChanged={reload} />}
    </div>
  );
}
