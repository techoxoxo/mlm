"use client";

import { useEffect, useRef, useState } from "react";

/** Counts up to `to` once it scrolls into view. */
export function CountUp({ to, prefix = "", suffix = "", decimals = 0 }: { to: number; prefix?: string; suffix?: string; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [v, setV] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer = 0;
    const run = () => {
      const t0 = Date.now();
      timer = window.setInterval(() => {
        const p = Math.min(1, (Date.now() - t0) / 1400);
        setV(to * (1 - Math.pow(1 - p, 3)));
        if (p >= 1) window.clearInterval(timer);
      }, 30);
    };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { run(); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); window.clearInterval(timer); };
  }, [to]);
  return <span ref={ref}>{prefix}{v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</span>;
}
