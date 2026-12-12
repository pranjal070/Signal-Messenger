"use client";
import { Users } from "lucide-react";
import { assetUrl } from "@/services/api";
import { initials } from "@/services/format";

interface Props {
  name: string;
  url?: string | null;
  color?: string;
  size?: number;
  group?: boolean;
  online?: boolean;
  className?: string;
}

/** Round avatar: uploaded image, otherwise coloured initials (or a group icon). */
export function Avatar({ name, url, color = "#3A76F0", size = 48, group, online, className = "" }: Props) {
  const src = assetUrl(url);
  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} className="h-full w-full rounded-full object-cover" />
      ) : (
        <div className="flex h-full w-full select-none items-center justify-center rounded-full font-semibold text-white"
          style={{ backgroundColor: color, fontSize: size * 0.38 }} aria-label={name}>
          {group ? <Users style={{ width: size * 0.48, height: size * 0.48 }} /> : initials(name)}
        </div>
      )}
      {online !== undefined && (
        <span title={online ? "Online" : "Offline"} className={`absolute bottom-0 right-0 rounded-full border-2 border-sidebar ${online ? "bg-emerald-500" : "hidden"}`}
          style={{ width: Math.max(10, size * 0.26), height: Math.max(10, size * 0.26) }} />
      )}
    </div>
  );
}
