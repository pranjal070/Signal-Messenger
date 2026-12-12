import type { Metadata, Viewport } from "next";
import "../styles/globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = { title: "Signal", description: "Signal Messenger clone — fast, private, real-time messaging.", icons: { icon: "/favicon.svg" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#3A76F0" };

// Applies the saved theme before first paint to avoid a light-mode flash.
const themeScript = `try{var t=localStorage.getItem('signal_theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
