"use client";

import { useEffect, useRef } from "react";

export type PinSlide = { kicker: string; title: string; body: string; img: string; tag: string };

/**
 * Full-screen slides that stay pinned while you scroll: the page scrolls
 * down, the slides move sideways, and each picture drifts at its own speed.
 */
export function PinnedSlides({ slides }: { slides: PinSlide[] }) {
  const root = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const n = slides.length;

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = root.current;
      const tr = track.current;
      if (!el || !tr) return;
      const r = el.getBoundingClientRect();
      const span = r.height - window.innerHeight;
      const p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
      const pos = p * (n - 1);
      tr.style.transform = `translate3d(${(-pos * 100) / n}%,0,0)`;
      if (fill.current) fill.current.style.transform = `scaleX(${p})`;
      tr.querySelectorAll<HTMLElement>("[data-slide]").forEach((s, i) => {
        const d = i - pos; // 0 when centred
        const img = s.querySelector<HTMLElement>(".ps-img");
        const txt = s.querySelector<HTMLElement>(".ps-txt");
        if (img) img.style.transform = `translate3d(${d * 260}px,0,0) rotate(${d * -9}deg) scale(${1 - Math.min(Math.abs(d), 1) * 0.25})`;
        if (txt) { txt.style.transform = `translate3d(${d * -90}px,0,0)`; txt.style.opacity = String(Math.max(0, 1 - Math.abs(d) * 1.3)); }
        s.classList.toggle("act", Math.abs(d) < 0.5);
      });
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); if (raf) cancelAnimationFrame(raf); };
  }, [n]);

  return (
    <section ref={root} className="ps" style={{ height: `${n * 90 + 30}vh` }} aria-label="The plan in four slides">
      <div className="ps-pin">
        <div className="ps-bar"><div ref={fill} /></div>
        <div className="ps-track" ref={track} style={{ width: `${n * 100}%` }}>
          {slides.map((s, i) => (
            <div key={s.title} className="ps-slide" data-slide style={{ width: `${100 / n}%` }}>
              <div className="ps-in">
                <div className="ps-txt">
                  <span className="ps-no">{String(i + 1).padStart(2, "0")}<small> / {String(n).padStart(2, "0")}</small></span>
                  <span className="kicker">{s.kicker}</span>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                  <span className="ps-tag">{s.tag}</span>
                </div>
                <div className="ps-art"><div className="ps-ring" /><img className="ps-img" src={s.img} alt="" /></div>
              </div>
            </div>
          ))}
        </div>
        <div className="ps-hint">Keep scrolling →</div>
      </div>
    </section>
  );
}
