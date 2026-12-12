"use client";
import { useEffect, useRef } from "react";

/**
 * Pure-black backdrop with overlapping dashed orbit arcs and little squares / dots / rings sliding along them
 * (original artwork, canvas 2D, no dependencies). A very faint haze sits at the top edge.
 * Pointer gives a gentle parallax. Honors prefers-reduced-motion (draws one still frame).
 */
type Shape = "square" | "dot" | "ring" | "ghost";
type Marker = { t: number; v: number; color: string; size: number; shape: Shape };
type Arc = { cx: number; cy: number; r: number; dash: number; drift: number; marks: Marker[] };

const FILL = ["#ff9a2e", "#3ee8f5", "#1f3fd0", "#ffffff", "#ffe600", "#6be04a", "#ff4d2e"];
const RINGS = ["#9a9aa6", "#2a46d8", "#3ee8f5", "#ffffff", "#ffe600"];
// on the blue panel: lighter colours so every marker reads against the blue
const FILL_PANEL = ["#ffb347", "#7ff3ff", "#ffffff", "#ffe600", "#8cf06b", "#ff7a59", "#ffffff"];
const RINGS_PANEL = ["#ffffff", "#7ff3ff", "#ffe600", "#cfe0ff"];
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const TAU = Math.PI * 2;

export function OrbitBackground({ variant = "black" }: { variant?: "black" | "panel" }) {
  const panel = variant === "panel";
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const c2d = canvas.getContext("2d");
    if (!c2d) return;
    const ctx: CanvasRenderingContext2D = c2d;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, raf = 0, last = performance.now(), time = 0;
    let arcs: Arc[] = [];
    const mouse = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5 };

    const makeMarker = (t: number, v: number): Marker => {
      const r = Math.random();
      const shape: Shape = r < 0.42 ? "square" : r < 0.7 ? "dot" : r < 0.9 ? "ring" : "ghost";
      return { t, v, shape, size: shape === "ring" ? rand(9, 13) : shape === "ghost" ? 14 : rand(10, 15),
        color: shape === "ring" ? pick(panel ? RINGS_PANEL : RINGS) : shape === "ghost" ? (panel ? "#9db8f5" : "#6b6b78") : pick(panel ? FILL_PANEL : FILL) };
    };

    const build = () => {
      const R = Math.max(W, H);
      const defs: [number, number, number][] = [   // centre x, centre y (fractions), radius (× longest side)
        [0.2, 1.0, 0.55], [0.46, 1.25, 0.72], [0.74, 1.05, 0.5], [0.95, 1.2, 0.58],
        [0.38, 1.12, 0.3], [0.8, 0.98, 0.26], [0.06, 1.1, 0.34],
      ];
      arcs = defs.map(([x, y, r]) => {
        const marks: Marker[] = [];
        const trains = Math.floor(rand(2, 4));
        for (let k = 0; k < trains; k++) {          // small "trains" of markers moving together, like the reference
          const head = rand(0.05, 0.9), v = rand(0.01, 0.028) * (Math.random() < 0.25 ? -1 : 1), n = Math.floor(rand(2, 6));
          for (let j = 0; j < n; j++) marks.push(makeMarker(head - Math.sign(v) * j * rand(0.018, 0.04), v));
        }
        return { cx: x * W, cy: (panel ? y + 0.16 : y) * H, r: r * R, dash: rand(5, 8), drift: rand(0, TAU), marks };
      });
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const box = canvas.parentElement;
      W = panel && box ? box.clientWidth : window.innerWidth; H = panel && box ? box.clientHeight : window.innerHeight;
      canvas.width = Math.floor(W * dpr); canvas.height = Math.floor(H * dpr);
      canvas.style.width = W + "px"; canvas.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
      if (reduced) frame(0);
    };

    const pt = (a: Arc, t: number, depth: number) => {
      const ang = Math.PI + t * Math.PI;
      const r = a.r + Math.sin(time * 0.35 + a.drift) * 6;
      return { x: a.cx + Math.cos(ang) * r + (mouse.sx - 0.5) * -34 * depth, y: a.cy + Math.sin(ang) * r + (mouse.sy - 0.5) * -20 * depth };
    };

    const drawPlane = () => {   // paper plane gliding back and forth along a big arc, with a glowing trail
      const a = arcs[1]; if (!a) return;
      const tt = (k: number) => 0.515 + 0.155 * Math.sin((time - k) * 0.5);
      const dir = Math.cos(time * 0.5) >= 0 ? 1 : -1;
      for (let k = 14; k >= 1; k--) {
        const q = pt(a, tt(k * 0.07), 1.4);
        ctx.globalAlpha = (1 - k / 15) * 0.5; ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.arc(q.x, q.y, 2.6 * (1 - k / 18), 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
      const t0 = tt(0), p0 = pt(a, t0, 1.4), p1 = pt(a, t0 + 0.004 * dir, 1.4);
      ctx.save(); ctx.translate(p0.x, p0.y); ctx.rotate(Math.atan2(p1.y - p0.y, p1.x - p0.x)); ctx.scale(1.7, 1.7);
      ctx.shadowColor = "rgba(255,255,255,0.9)"; ctx.shadowBlur = 16; ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-10, -8); ctx.lineTo(-5, 0); ctx.lineTo(-10, 8); ctx.closePath(); ctx.fill();
      ctx.restore();
    };

    function frame(dt: number) {
      time += dt;
      mouse.sx += (mouse.x - mouse.sx) * Math.min(1, dt * 3);
      mouse.sy += (mouse.y - mouse.sy) * Math.min(1, dt * 3);
      if (panel) ctx.clearRect(0, 0, W, H); else { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); }
      const haze = ctx.createLinearGradient(0, 0, 0, H * 0.5);   // faint top haze
      haze.addColorStop(0, "rgba(120,112,140,0.28)"); haze.addColorStop(0.45, "rgba(40,44,80,0.12)"); haze.addColorStop(1, "rgba(0,0,0,0)");
      if (!panel) { ctx.fillStyle = haze; ctx.fillRect(0, 0, W, H * 0.5); }

      arcs.forEach((a, i) => {
        const depth = 0.5 + i * 0.12;
        ctx.save();
        ctx.setLineDash([a.dash, a.dash]);
        ctx.lineDashOffset = -time * 6 * (i % 2 ? 1 : -1);
        ctx.strokeStyle = panel ? "rgba(255,255,255,0.38)" : "rgba(210,214,230,0.30)"; ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = 0; k <= 120; k++) { const p = pt(a, k / 120, depth); k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
        ctx.stroke(); ctx.restore();

        for (const m of a.marks) {
          m.t += m.v * dt;
          if (m.t > 1.02) m.t = -0.02; else if (m.t < -0.02) m.t = 1.02;
          const edge = Math.min(1, Math.sin(Math.max(0, Math.min(1, m.t)) * Math.PI) * 5);
          if (edge <= 0.02) continue;
          const p = pt(a, m.t, 1), s = m.size * 0.62;
          ctx.globalAlpha = edge;
          if (m.shape === "square") { ctx.fillStyle = m.color; ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s); }
          else if (m.shape === "ghost") { ctx.fillStyle = m.color; ctx.globalAlpha = edge * 0.7; ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s); ctx.globalAlpha = edge * 0.9; ctx.strokeStyle = "#cfcfda"; ctx.beginPath(); ctx.moveTo(p.x - 2, p.y + 2); ctx.lineTo(p.x + 2, p.y - 2); ctx.stroke(); }
          else if (m.shape === "dot") { ctx.fillStyle = m.color; ctx.beginPath(); ctx.arc(p.x, p.y, s / 2, 0, TAU); ctx.fill(); }
          else { ctx.strokeStyle = m.color; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(p.x, p.y, s / 2, 0, TAU); ctx.stroke(); }
          ctx.globalAlpha = 1;
        }
      });
      if (panel) drawPlane();
    }

    const loop = (now: number) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; frame(dt); raf = requestAnimationFrame(loop); };
    const onMove = (e: PointerEvent) => { mouse.x = e.clientX / W; mouse.y = e.clientY / H; };
    resize();
    window.addEventListener("resize", resize);
    const ro = panel && canvas.parentElement ? new ResizeObserver(resize) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);
    if (!reduced) { window.addEventListener("pointermove", onMove); raf = requestAnimationFrame((t) => { last = t; loop(t); }); }
    return () => { ro?.disconnect(); cancelAnimationFrame(raf); window.removeEventListener("resize", resize); window.removeEventListener("pointermove", onMove); };
  }, [panel]);

  return <canvas ref={ref} aria-hidden className={panel ? "absolute inset-0 h-full w-full" : "fixed inset-0 h-full w-full bg-black"} />;
}
