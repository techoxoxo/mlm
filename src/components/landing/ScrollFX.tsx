"use client";

import { useEffect, useRef } from "react";

/**
 * Page-wide motion: a scroll progress bar, scroll parallax
 * (data-px = vertical speed, data-pxx = horizontal speed) and 3D mouse tilt for `.tilt` cards.
 */
export function ScrollFX() {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-px],[data-pxx]"));
    let raf = 0;

    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      const max = document.documentElement.scrollHeight - vh;
      if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? Math.min(1, window.scrollY / max) : 0})`;
      if (reduce) return;
      for (const el of els) {
        const host = el.parentElement ?? el;
        const r = host.getBoundingClientRect();
        if (r.bottom < -300 || r.top > vh + 300) continue;
        const off = r.top + r.height / 2 - vh / 2;
        const sy = parseFloat(el.dataset.px ?? "0");
        const sx = parseFloat(el.dataset.pxx ?? "0");
        el.style.setProperty("--py", `${(-off * sy).toFixed(1)}px`);
        el.style.setProperty("--pxx", `${(-off * sx).toFixed(1)}px`);
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    const onMove = (e: PointerEvent) => {
      if (reduce || e.pointerType === "touch") return;
      const t = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(".tilt");
      if (!t) return;
      const r = t.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      t.style.setProperty("--ry", `${(x * 14).toFixed(2)}deg`);
      t.style.setProperty("--rx", `${(-y * 14).toFixed(2)}deg`);
      t.style.setProperty("--gx", `${((x + 0.5) * 100).toFixed(0)}%`);
      t.style.setProperty("--gy", `${((y + 0.5) * 100).toFixed(0)}%`);
    };
    const onOut = (e: PointerEvent) => {
      const t = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(".tilt");
      if (!t || t.contains(e.relatedTarget as Node | null)) return;
      t.style.setProperty("--rx", "0deg");
      t.style.setProperty("--ry", "0deg");
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerout", onOut);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return <div className="fx-progress"><div ref={bar} /></div>;
}
