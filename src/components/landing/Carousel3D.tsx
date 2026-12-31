"use client";

import { useEffect, useRef, useState } from "react";

export type Slide = { title: string; desc: string };

/** A 3D coverflow carousel: cards rotate in depth around the active one. */
export function Carousel3D({ slides }: { slides: Slide[] }) {
  const n = slides.length;
  const [i, setI] = useState(0);
  const [hover, setHover] = useState(false);
  const drag = useRef<number | null>(null);

  useEffect(() => {
    if (hover) return;
    const t = window.setInterval(() => setI((x) => (x + 1) % n), 4800);
    return () => window.clearInterval(t);
  }, [hover, n]);

  const go = (d: number) => setI((x) => (x + d + n) % n);

  return (
    <div
      className="c3-wrap"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onPointerDown={(e) => { drag.current = e.clientX; }}
      onPointerUp={(e) => {
        if (drag.current === null) return;
        const dx = e.clientX - drag.current;
        drag.current = null;
        if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
      }}
    >
      <div className="c3-stage">
        {slides.map((s, k) => {
          let d = k - i;
          if (d > n / 2) d -= n;
          if (d < -n / 2) d += n;
          const a = Math.abs(d);
          return (
            <article
              key={s.title}
              className={`c3-card ${d === 0 ? "on" : ""}`}
              aria-hidden={d !== 0}
              onClick={() => d !== 0 && setI(k)}
              style={{
                transform: `translateX(${d * 62}%) translateZ(${-a * 160}px) rotateY(${d * -32}deg) scale(${1 - a * 0.06})`,
                opacity: a > 2 ? 0 : 1, filter: `brightness(${1 - a * 0.28})`,
                zIndex: 10 - a,
                pointerEvents: a > 2 ? "none" : "auto",
              }}
            >
              <span className="c3-num">{String(k + 1).padStart(2, "0")}</span>
              <h4>{s.title}</h4>
              <p>{s.desc}</p>
            </article>
          );
        })}
      </div>
      <div className="c3-ctl">
        <button type="button" aria-label="Previous" onClick={() => go(-1)}>‹</button>
        <div className="c3-dots">
          {slides.map((s, k) => <button type="button" key={s.title} aria-label={`Slide ${k + 1}`} className={k === i ? "on" : ""} onClick={() => setI(k)} />)}
        </div>
        <button type="button" aria-label="Next" onClick={() => go(1)}>›</button>
      </div>
    </div>
  );
}
