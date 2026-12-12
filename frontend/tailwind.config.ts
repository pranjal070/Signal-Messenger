import type { Config } from "tailwindcss";

// Colours are CSS variables (see styles/globals.css) so light/dark mode is a single class switch.
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./hooks/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        signal: { DEFAULT: v("accent"), hover: v("accent-hover"), soft: v("accent-soft") },
        surface: v("surface"), sidebar: v("sidebar"), panel: v("panel"), line: v("line"),
        ink: { DEFAULT: v("ink"), 2: v("ink-2"), 3: v("ink-3") },
        bubble: { out: v("bubble-out"), in: v("bubble-in"), "in-text": v("bubble-in-text") },
        hover: v("hover"), selected: v("selected"),
      },
      fontFamily: { sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"] },
      keyframes: {
        pop: { "0%": { transform: "scale(.96)", opacity: "0" }, "100%": { transform: "scale(1)", opacity: "1" } },
        slideUp: { "0%": { transform: "translateY(8px)", opacity: "0" }, "100%": { transform: "translateY(0)", opacity: "1" } },
        slideIn: { "0%": { transform: "translateX(100%)" }, "100%": { transform: "translateX(0)" } },
        dot: { "0%,80%,100%": { opacity: ".25" }, "40%": { opacity: "1" } },
      },
      animation: { pop: "pop .15s ease-out", slideUp: "slideUp .2s ease-out", slideIn: "slideIn .22s ease-out", dot: "dot 1.2s infinite" },
    },
  },
  plugins: [],
};
export default config;
