"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bell, CircleDashed, Laptop, Loader2, LogOut, Lock, Monitor, Moon, Palette, Sun, User as UserIcon } from "lucide-react";
import { AvatarPicker } from "@/components/AvatarPicker";
import { BlockedUsers } from "@/components/BlockedUsers";
import { StatusPrivacySettings } from "@/components/StatusPrivacySettings";
import { ComingSoonBadge } from "@/components/ComingSoon";
import { useRequireAuth } from "@/hooks/useAuth";
import { useTheme, type ThemeChoice } from "@/hooks/useTheme";
import { useToast } from "@/hooks/useToast";
import { api } from "@/services/api";

type Section = "profile" | "appearance" | "notifications" | "privacy" | "devices" | "stories";
const SECTIONS: { id: Section; label: string; icon: React.ReactNode }[] = [
  { id: "profile", label: "Profile", icon: <UserIcon className="h-5 w-5" /> },
  { id: "appearance", label: "Appearance", icon: <Palette className="h-5 w-5" /> },
  { id: "notifications", label: "Notifications", icon: <Bell className="h-5 w-5" /> },
  { id: "privacy", label: "Privacy", icon: <Lock className="h-5 w-5" /> },
  { id: "devices", label: "Linked devices", icon: <Laptop className="h-5 w-5" /> },
  { id: "stories", label: "Stories", icon: <CircleDashed className="h-5 w-5" /> },
];

function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange?: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange?.(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${on ? "bg-signal" : "bg-line"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function Row({ title, desc, children, soon }: { title: string; desc?: string; children: React.ReactNode; soon?: boolean }) {
  return (
    <div className="flex items-center gap-4 border-b border-line py-4 last:border-0">
      <div className="min-w-0 flex-1"><p className="flex items-center gap-2 text-sm font-semibold">{title}{soon && <ComingSoonBadge />}</p>{desc && <p className="mt-0.5 text-sm text-ink-2">{desc}</p>}</div>
      {children}
    </div>
  );
}

export default function SettingsPage() {
  const { user, loading, setUser, signOut } = useRequireAuth();
  const { theme, setTheme } = useTheme();
  const { toast, enabled, setEnabled } = useToast();
  const router = useRouter();
  const [section, setSection] = useState<Section>("profile");
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [avatar, setAvatar] = useState<{ url: string | null; color: string }>({ url: null, color: "#3A76F0" });
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (user) { setName(user.display_name); setAbout(user.about); setAvatar({ url: user.avatar_url, color: user.avatar_color }); } }, [user]);
  if (loading || !user) return <div className="flex h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-signal" /></div>;

  const dirty = name.trim() !== user.display_name || about !== user.about || avatar.url !== user.avatar_url || avatar.color !== user.avatar_color;
  const save = async () => {
    if (!name.trim()) return toast({ kind: "error", title: "Name can't be empty" });
    setBusy(true);
    try {
      setUser(await api.updateMe({ display_name: name.trim(), about, avatar_color: avatar.color, ...(avatar.url ? { avatar_url: avatar.url } : { remove_avatar: true }) }));
      toast({ kind: "success", title: "Profile updated" });
    } catch (e) { toast({ kind: "error", title: "Couldn't save", body: (e as Error).message }); }
    finally { setBusy(false); }
  };

  const themes: { id: ThemeChoice; label: string; icon: React.ReactNode }[] = [
    { id: "light", label: "Light", icon: <Sun className="h-5 w-5" /> }, { id: "dark", label: "Dark", icon: <Moon className="h-5 w-5" /> }, { id: "system", label: "System", icon: <Monitor className="h-5 w-5" /> },
  ];

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col md:flex-row">
      <aside className="border-b border-line p-3 md:w-64 md:shrink-0 md:border-b-0 md:border-r md:p-5">
        <div className="mb-2 flex items-center gap-2 md:mb-5">
          <button aria-label="Back to chats" onClick={() => router.push("/chat")} className="icon-btn"><ArrowLeft className="h-5 w-5" /></button>
          <h1 className="text-xl font-semibold">Settings</h1>
        </div>
        <nav className="flex gap-1 overflow-x-auto md:flex-col" aria-label="Settings sections">
          {SECTIONS.map((s) => (
            <button key={s.id} onClick={() => setSection(s.id)} aria-current={section === s.id}
              className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${section === s.id ? "bg-signal-soft text-signal" : "text-ink-2 hover:bg-hover"}`}>{s.icon}{s.label}</button>
          ))}
          <button onClick={() => { signOut(); router.replace("/login"); }} className="flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-red-500 transition hover:bg-red-500/10 md:mt-4"><LogOut className="h-5 w-5" />Log out</button>
        </nav>
      </aside>

      <main className="flex-1 p-5 md:p-8">
        {section === "profile" && (
          <div className="max-w-md space-y-6">
            <h2 className="text-lg font-semibold">Profile</h2>
            <AvatarPicker name={name} url={avatar.url} color={avatar.color} onChange={setAvatar} />
            <label className="block text-sm font-medium">Name<input className="input mt-1.5" maxLength={64} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="block text-sm font-medium">About<input className="input mt-1.5" maxLength={140} value={about} onChange={(e) => setAbout(e.target.value)} /></label>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-hover p-3"><p className="text-xs text-ink-3">Username</p><p className="font-semibold">@{user.username}</p></div>
              <div className="rounded-xl bg-hover p-3"><p className="text-xs text-ink-3">Email{user.email_verified ? " · verified" : ""}</p><p className="truncate font-semibold">{user.email ?? "Not set"}</p></div>
            </div>
            <button className="btn-primary" disabled={!dirty || busy} onClick={save}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save changes</button>
          </div>
        )}
        {section === "appearance" && (
          <div className="max-w-md"><h2 className="mb-4 text-lg font-semibold">Appearance</h2>
            <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Theme">
              {themes.map((t) => (
                <button key={t.id} role="radio" aria-checked={theme === t.id} onClick={() => setTheme(t.id)}
                  className={`flex flex-col items-center gap-2 rounded-xl border-2 p-4 text-sm font-semibold transition ${theme === t.id ? "border-signal bg-signal-soft text-signal" : "border-line hover:bg-hover"}`}>{t.icon}{t.label}</button>
              ))}
            </div>
          </div>
        )}
        {section === "notifications" && (
          <div className="max-w-xl"><h2 className="mb-2 text-lg font-semibold">Notifications</h2>
            <Row title="In-app message toasts" desc="Show a popup when a message arrives in a chat you don't have open."><Toggle label="In-app toasts" on={enabled} onChange={setEnabled} /></Row>
            <Row title="Message sounds" soon desc="Play a sound for new messages."><Toggle label="Message sounds" on={false} disabled /></Row>
            <Row title="Desktop notifications" soon desc="System notifications when the app is in the background."><Toggle label="Desktop notifications" on={false} disabled /></Row>
            <Row title="Show message preview" soon><Toggle label="Show message preview" on disabled /></Row>
          </div>
        )}
        {section === "privacy" && (
          <div className="max-w-xl pb-10"><h2 className="mb-2 text-lg font-semibold">Privacy</h2>
            <Row title="Read receipts" soon desc="Let others know when you've read their messages."><Toggle label="Read receipts" on disabled /></Row>
            <Row title="Typing indicators" soon><Toggle label="Typing indicators" on disabled /></Row>
            <Row title="Disappearing messages" soon desc="Default timer for new chats."><span className="text-sm text-ink-3">Off</span></Row>
            <Row title="Screen lock" soon><Toggle label="Screen lock" on={false} disabled /></Row>
            <h3 className="mb-2 mt-8 text-base font-semibold">Status privacy</h3>
            <StatusPrivacySettings />
            <h3 className="mb-2 mt-10 text-base font-semibold">Blocked users</h3>
            <BlockedUsers />
          </div>
        )}
        {section === "devices" && (
          <div className="flex max-w-md flex-col items-center py-10 text-center"><div className="flex h-16 w-16 items-center justify-center rounded-full bg-signal-soft text-signal"><Laptop className="h-8 w-8" /></div>
            <h2 className="mt-4 text-lg font-semibold">Linked devices</h2><p className="mt-1 text-sm text-ink-2">Link Signal Desktop or an iPad by scanning a QR code.</p><div className="mt-3"><ComingSoonBadge /></div>
            <button className="btn-primary mt-5" disabled>Link new device</button></div>
        )}
        {section === "stories" && (
          <div className="flex max-w-md flex-col items-center py-10 text-center"><div className="flex h-16 w-16 items-center justify-center rounded-full bg-signal-soft text-signal"><CircleDashed className="h-8 w-8" /></div>
            <h2 className="mt-4 text-lg font-semibold">Stories</h2><p className="mt-1 text-sm text-ink-2">Status updates (text, photo, video) live in the Updates tab. Choose who sees them under Privacy → Status privacy.</p></div>
        )}
      </main>
    </div>
  );
}
