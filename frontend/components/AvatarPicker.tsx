"use client";
import { useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { Avatar } from "./Avatar";
import { api } from "@/services/api";

export const AVATAR_COLORS = ["#3A76F0", "#E5603B", "#9B59B6", "#1FA37A", "#D6336C", "#C28A00", "#2C8DD6", "#6C757D"];

interface Props {
  name: string;
  url: string | null;
  color: string;
  token?: string;                       // signup token during onboarding
  onChange: (v: { url: string | null; color: string }) => void;
}

/** Upload a photo or pick a colour for the initials avatar. */
export function AvatarPicker({ name, url, color, token, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return setError("Please choose an image file");
    setBusy(true); setError(null);
    try { onChange({ url: (await api.uploadAvatar(f, token)).url, color }); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative">
        <Avatar name={name || "?"} url={url} color={color} size={96} />
        {busy && <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40"><Loader2 className="h-6 w-6 animate-spin text-white" /></div>}
        <button type="button" aria-label="Upload photo" onClick={() => input.current?.click()} className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full bg-signal text-white shadow transition hover:bg-signal-hover"><Camera className="h-4 w-4" /></button>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <div className="flex flex-wrap justify-center gap-2" role="radiogroup" aria-label="Avatar colour">
        {AVATAR_COLORS.map((c) => (
          <button type="button" key={c} role="radio" aria-checked={color === c && !url} aria-label={`Colour ${c}`} onClick={() => onChange({ url: null, color: c })}
            className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-surface transition hover:scale-110 ${color === c && !url ? "ring-2 ring-signal" : ""}`} style={{ background: c }} />
        ))}
      </div>
      {url && <button type="button" onClick={() => onChange({ url: null, color })} className="flex items-center gap-1 text-xs font-medium text-ink-2 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" />Remove photo</button>}
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
