import { Avatar } from "./Avatar";
import type { User } from "@/types";

/** Avatar with a WhatsApp-style ring: one arc per status, blue while unseen, grey once seen. */
export function StatusRing({ user, count, seen, size = 52 }: { user: Pick<User, "display_name" | "avatar_url" | "avatar_color">; count: number; seen: boolean; size?: number }) {
  const R = size / 2 - 1.5, C = 2 * Math.PI * R, n = Math.max(count, 1);
  const gap = n > 1 ? 5 : 0, seg = C / n - gap;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {count > 0 && (
        <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
          {Array.from({ length: n }).map((_, i) => (
            <circle key={i} cx={size / 2} cy={size / 2} r={R} fill="none" strokeWidth={2.5} strokeLinecap="round"
              stroke={seen ? "rgb(var(--ink-3) / .5)" : "rgb(var(--accent))"} strokeDasharray={`${Math.max(seg, 1)} ${C - Math.max(seg, 1)}`} strokeDashoffset={-(i * (C / n))} />
          ))}
        </svg>
      )}
      <div className="absolute" style={{ inset: count > 0 ? 5 : 0 }}><Avatar name={user.display_name} url={user.avatar_url} color={user.avatar_color} size={count > 0 ? size - 10 : size} /></div>
    </div>
  );
}
