"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, Trash2, X } from "lucide-react";
import { Avatar } from "./Avatar";
import { Modal } from "./Modal";
import { StatusMedia } from "./StatusMedia";
import { api } from "@/services/api";
import { expiresLabel, statusTime } from "@/services/format";
import type { StatusGroup, StatusViewer as Viewer } from "@/types";

const DURATION = 5000;

/** Full-screen story viewer: progress bars, tap left/right, hold to pause, owner sees views and can delete. */
export function StatusViewer({ groups, start, meId, onClose, onChanged }: { groups: (StatusGroup & { mine?: boolean })[]; start: number; meId: number; onClose: () => void; onChanged: () => void }) {
  const [gi, setGi] = useState(start);
  const [si, setSi] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [viewers, setViewers] = useState<Viewer[] | null>(null);
  const group = groups[gi];
  const item = group?.statuses[si];
  const mine = group?.user.id === meId;
  const raf = useRef(0);
  const [dur, setDur] = useState(DURATION);  // videos play for their own length (3-30 s)
  useEffect(() => setDur(DURATION), [item?.id]);

  const next = useCallback(() => {
    if (!group) return;
    if (si < group.statuses.length - 1) { setSi(si + 1); setProgress(0); }
    else if (gi < groups.length - 1) { setGi(gi + 1); setSi(0); setProgress(0); }
    else { onChanged(); onClose(); }
  }, [group, si, gi, groups.length, onClose, onChanged]);
  const prev = () => {
    if (si > 0) { setSi(si - 1); setProgress(0); }
    else if (gi > 0) { setGi(gi - 1); setSi(0); setProgress(0); }
    else setProgress(0);
  };

  useEffect(() => { if (item && !mine) api.viewStatus(item.id).catch(() => {}); }, [item, mine]);
  useEffect(() => {
    if (!item || paused || viewers) return;
    let startAt = performance.now() - progress * dur;
    const tick = (now: number) => {
      const p = (now - startAt) / dur;
      if (p >= 1) { next(); return; }
      setProgress(p);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, paused, viewers, gi, si, dur]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") { onChanged(); onClose(); } else if (e.key === "ArrowRight") next(); else if (e.key === "ArrowLeft") prev(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  if (!group || !item) return null;
  const close = () => { onChanged(); onClose(); };
  const del = async () => {
    await api.deleteStatus(item.id).catch(() => {});
    onChanged();
    if (group.statuses.length === 1) onClose(); else { group.statuses.splice(si, 1); setSi(Math.min(si, group.statuses.length - 1)); setProgress(0); }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black" role="dialog" aria-label="Status viewer">
      <div className="relative flex h-full w-full max-w-[480px] select-none flex-col overflow-hidden bg-black sm:my-4 sm:h-[calc(100%-2rem)] sm:rounded-2xl"
        onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerLeave={() => setPaused(false)}>
        {item.kind === "text"
          ? <div className="flex flex-1 items-center justify-center px-8 text-center" style={{ backgroundColor: item.bg_color }}><p className="whitespace-pre-wrap break-words text-3xl font-semibold leading-snug text-white">{item.body}</p></div>
          : <div className="relative flex flex-1 items-center justify-center bg-black"><StatusMedia key={item.id} item={item} paused={paused || !!viewers} onDuration={setDur} /></div>}
        {item.kind !== "text" && item.body && <p className="absolute inset-x-0 bottom-16 bg-gradient-to-t from-black/70 to-transparent px-6 pb-3 pt-8 text-center text-base text-white">{item.body}</p>}

        <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent px-3 pb-6 pt-3">
          <div className="flex gap-1">
            {group.statuses.map((s, i) => (
              <div key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30"><div className="h-full bg-white" style={{ width: `${i < si ? 100 : i === si ? progress * 100 : 0}%` }} /></div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3 text-white">
            <Avatar name={group.user.display_name} url={group.user.avatar_url} color={group.user.avatar_color} size={36} />
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{mine ? "My status" : group.user.display_name}</p><p className="text-xs text-white/70">{statusTime(item.created_at)} · {expiresLabel(item.expires_at)}</p></div>
            {mine && <button aria-label="Delete status" onClick={(e) => { e.stopPropagation(); del(); }} onPointerDown={(e) => e.stopPropagation()} className="rounded-full p-2 hover:bg-white/15"><Trash2 className="h-5 w-5" /></button>}
            <button aria-label="Close" onClick={(e) => { e.stopPropagation(); close(); }} onPointerDown={(e) => e.stopPropagation()} className="rounded-full p-2 hover:bg-white/15"><X className="h-5 w-5" /></button>
          </div>
        </div>

        <button aria-label="Previous" className="absolute bottom-20 left-0 top-24 w-1/3" onClick={prev} />
        <button aria-label="Next" className="absolute bottom-20 right-0 top-24 w-1/3" onClick={next} />

        {mine && (
          <button onPointerDown={(e) => e.stopPropagation()} onClick={() => api.statusViews(item.id).then(setViewers).catch(() => setViewers([]))}
            className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-gradient-to-t from-black/70 to-transparent py-5 text-sm font-semibold text-white">
            <Eye className="h-5 w-5" />{item.view_count ?? 0}
          </button>
        )}
      </div>
      {viewers && (
        <div className="relative z-[80]"><Modal title={`Viewed by ${viewers.length}`} onClose={() => setViewers(null)}>
          {viewers.length === 0 ? <p className="px-6 py-10 text-center text-sm text-ink-2">No views yet</p> : viewers.map((v) => (
            <div key={v.user.id} className="flex items-center gap-3 px-5 py-3"><Avatar name={v.user.display_name} url={v.user.avatar_url} color={v.user.avatar_color} size={40} />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{v.user.display_name}</p><p className="text-xs text-ink-2">{statusTime(v.viewed_at)}</p></div></div>
          ))}
        </Modal></div>
      )}
    </div>
  );
}
