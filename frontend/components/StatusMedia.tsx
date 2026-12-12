"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Volume2, VolumeX } from "lucide-react";
import { assetUrl, fetchStatusMedia } from "@/services/api";
import type { StatusItem } from "@/types";

/** Private status media is fetched with the login token and shown from a temporary blob URL. */
function useMediaSrc(url: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setSrc(null); setFailed(false);
    if (!url) return;
    if (!url.startsWith("/status/")) { setSrc(assetUrl(url)); return; }  // old public image from before privacy existed
    let alive = true, obj: string | null = null;
    fetchStatusMedia(url).then((b) => { if (!alive) return; obj = URL.createObjectURL(b); setSrc(obj); }).catch(() => alive && setFailed(true));
    return () => { alive = false; if (obj) URL.revokeObjectURL(obj); };
  }, [url]);
  return { src, failed };
}

export function StatusMedia({ item, paused, onDuration }: { item: StatusItem; paused: boolean; onDuration: (ms: number) => void }) {
  const { src, failed } = useMediaSrc(item.media_url);
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (paused) v.pause(); else v.play().catch(() => {});
  }, [paused, src]);
  if (failed) return <p className="px-6 text-center text-sm text-white/80">This status is no longer available.</p>;
  if (!src) return <Loader2 className="h-8 w-8 animate-spin text-white/80" aria-label="Loading status" />;
  if (item.kind === "video") {
    return (
      <>
        <video ref={video} src={src} autoPlay playsInline muted={muted} className="max-h-full max-w-full object-contain"
          onLoadedMetadata={(e) => onDuration(Math.min(Math.max((e.currentTarget.duration || 5) * 1000, 3000), 30000))} />
        <button aria-label={muted ? "Unmute" : "Mute"} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setMuted((m) => !m); }}
          className="absolute bottom-16 right-3 z-10 rounded-full bg-black/50 p-2 text-white hover:bg-black/70">{muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}</button>
      </>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="Status" className="max-h-full max-w-full object-contain" draggable={false} />;
}
