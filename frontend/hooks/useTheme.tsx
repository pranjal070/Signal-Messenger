"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type ThemeChoice = "light" | "dark" | "system";
const Ctx = createContext<{ theme: ThemeChoice; isDark: boolean; setTheme: (t: ThemeChoice) => void; toggle: () => void } | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>("system");
  const [isDark, setIsDark] = useState(false);

  const apply = useCallback((t: ThemeChoice) => {
    const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    setIsDark(dark);
  }, []);

  useEffect(() => {
    const saved = (localStorage.getItem("signal_theme") as ThemeChoice) || "system";
    setThemeState(saved);
    apply(saved);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => (localStorage.getItem("signal_theme") ?? "system") === "system" && apply("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [apply]);

  const setTheme = useCallback((t: ThemeChoice) => {
    localStorage.setItem("signal_theme", t);
    setThemeState(t);
    apply(t);
  }, [apply]);

  return <Ctx.Provider value={{ theme, isDark, setTheme, toggle: () => setTheme(isDark ? "light" : "dark") }}>{children}</Ctx.Provider>;
}

export const useTheme = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTheme outside provider");
  return c;
};
