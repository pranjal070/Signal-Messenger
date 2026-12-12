"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/services/api";
import type { StatusFeed } from "@/types";

/** Status updates (24h). Loads on mount, refreshes every 30 s and whenever the tab becomes visible again. */
export function useStatusFeed() {
  const [feed, setFeed] = useState<StatusFeed>({ mine: [], others: [] });
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(() => api.statusFeed().then((f) => { setFeed(f); setLoaded(true); }).catch(() => setLoaded(true)), []);
  useEffect(() => {
    reload();
    const id = setInterval(reload, 30000);
    const vis = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [reload]);
  const unviewed = feed.others.filter((g) => !g.all_viewed).length;
  return { feed, loaded, reload, unviewed };
}
