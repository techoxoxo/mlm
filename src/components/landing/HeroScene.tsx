"use client";
import { sliceFor } from "@/lib/wheel";

import { useRef, useState } from "react";

const SLICES = 8;

/**
 * The hero: a wheel visitors can actually spin (a demo that follows the real rules: usually the
 * base rate, sometimes a bonus), floating gold objects that follow the pointer, and a coin burst.
 */
export function HeroScene({ base, max, bonusChance, pkg = 1000 }: { base: number; max: number; bonusChance: number; pkg?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [rot, setRot] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [res, setRes] = useState<{ pct: number; bonus: boolean; n: number } | null>(null);
  const [spins, setSpins] = useState(0);

  const move = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    box.current!.style.setProperty("--mx", String(((e.clientX - r.left) / r.width - 0.5) * 2));
    box.current!.style.setProperty("--my", String(((e.clientY - r.top) / r.height - 0.5) * 2));
  };

  const spin = () => {
    if (spinning) return;
    const bonus = Math.random() < bonusChance;
    const pct = bonus ? Math.round((base + Math.random() * (max - base)) * 100) / 100 : base;
    const k = sliceFor(pct, bonus);
    const jitter = (Math.random() - 0.5) * 28;
    const target = rot - (rot % 360) + 360 * 6 + (360 - (k * 45 + 22.5)) + jitter;
    setRes(null);
    setSpinning(true);
    setRot(target);
    window.setTimeout(() => {
      setSpinning(false);
      setRes({ pct, bonus, n: spins + 1 });
      setSpins((n) => n + 1);
    }, 4300);
  };

  const L = (depth: number) => ({ transform: `translate3d(calc(var(--mx,0) * ${depth}px), calc(var(--my,0) * ${depth}px), 0)` });

  return (
    <div ref={box} onPointerMove={move} className="hs" style={{ position: "relative", width: "100%", maxWidth: 520, aspectRatio: "1 / 1", margin: "0 auto" }}>
      <div className="hs-glow" />
      <div className="hs-ring hs-ring1" />
      <div className="hs-ring hs-ring2" />

      {/* floating objects */}
      <div className="hs-l" style={{ ...L(26), left: "-2%", top: "8%", width: "24%" }}><img className="hs-f" style={{ animationDelay: "0s" }} src="/landing/calendar.svg" alt="" /></div>
      <div className="hs-l" style={{ ...L(-30), right: "-3%", top: "4%", width: "28%" }}><img className="hs-f" style={{ animationDelay: "-2s" }} src="/landing/crown.svg" alt="" /></div>
      <div className="hs-l" style={{ ...L(34), left: "-6%", bottom: "6%", width: "36%" }}><img className="hs-f" style={{ animationDelay: "-1s" }} src="/landing/coins.svg" alt="" /></div>
      <div className="hs-l" style={{ ...L(-22), right: "-4%", bottom: "9%", width: "27%" }}><img className="hs-f" style={{ animationDelay: "-3s" }} src="/landing/gift.svg" alt="" /></div>
      <div className="hs-l" style={{ ...L(16), left: "40%", top: "-7%", width: "15%" }}><img className="hs-f" style={{ animationDelay: "-1.5s" }} src="/landing/bolt.svg" alt="" /></div>

      {/* the wheel */}
      <div className="hs-l" style={{ ...L(8), left: "17%", top: "15%", width: "66%", aspectRatio: "1/1" }}>
        <div className="hs-wheelwrap">
          <img src="/landing/wheel.svg" alt="Daily spin wheel" className="hs-wheel" style={{ transform: `rotate(${rot}deg)`, transition: spinning ? "transform 4.1s cubic-bezier(.12,.72,.1,1)" : "none" }} draggable={false} />
          <div className="hs-pointer" />
          <button type="button" className="hs-go" onClick={spin} disabled={spinning} aria-label="Spin the wheel">{spinning ? "…" : "SPIN"}</button>
        </div>
      </div>

      {/* result */}
      <div className="hs-res" aria-live="polite">
        {!res && !spinning && <><b>Try it.</b> Press SPIN. This is a demo of the daily spin.</>}
        {spinning && <>Spinning…</>}
        {res && !spinning && (
          <>
            <span style={{ color: res.bonus ? "#ffd35c" : "#fff", fontWeight: 800, fontSize: 20 }}>{res.bonus ? "BONUS! " : ""}{res.pct.toFixed(2)}%</span>
            <span> on a ${pkg.toLocaleString()} package = <b style={{ color: "#7ee0a0" }}>${((pkg * res.pct) / 100).toFixed(2)}</b> today</span>
            <small>Demo only. Real spins start after you join, once a day on weekdays.</small>
          </>
        )}
      </div>

      {res && !spinning && (
        <div key={res.n} className="hs-burst" aria-hidden>
          {Array.from({ length: 16 }).map((_, i) => (
            <i key={i} style={{ ["--a" as string]: `${(i / 16) * 360}deg`, ["--d" as string]: `${90 + (i % 4) * 28}px`, animationDelay: `${(i % 5) * 30}ms` }} />
          ))}
        </div>
      )}
    </div>
  );
}
