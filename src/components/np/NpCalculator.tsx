"use client";
import { useState } from "react";

const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** Simple example for visitors: base spin rate only, no team income. */
export function NpCalculator({ min, step, max, base, capLow, capHigh }: { min: number; step: number; max: number; base: number; capLow: number; capHigh: number }) {
  const [pkg, setPkg] = useState(1000);
  const p = Math.min(max, Math.max(min, Math.round(pkg / step) * step || min));
  const day = (p * base) / 100;
  return (
    <div className="card" style={{ padding: 28, maxWidth: 760, margin: "0 auto", textAlign: "left" }}>
      <h3 style={{ margin: "0 0 6px", fontSize: 20 }}>See what a package can do</h3>
      <p style={{ margin: "0 0 18px", color: "var(--muted)", fontSize: 14 }}>An example using only the daily spin at its usual rate ({base}%). Team income is extra.</p>
      <input type="range" min={min} max={Math.min(max, 20000)} step={step} value={p} onChange={(e) => setPkg(Number(e.target.value))} style={{ width: "100%" }} />
      <div style={{ fontSize: 28, fontWeight: 800, margin: "8px 0 16px" }}>{usd(p)} package</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
        {[["Each weekday", usd(day)], ["Each week (5 days)", usd(day * 5)], [`Limit on your own (${capLow}×)`, usd(p * capLow)], [`Limit as a working member (${capHigh}×)`, usd(p * capHigh)]].map(([l, v]) => (
          <div key={l} style={{ padding: 14, borderRadius: 12, border: "1px solid var(--border)" }}>
            <div style={{ fontSize: 12, color: "var(--faint)" }}>{l}</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{v}</div>
          </div>
        ))}
      </div>
      <p style={{ fontSize: 12, color: "var(--faint)", margin: "14px 0 0" }}>This is an illustration, not a promise. Actual spin results vary each day, and there is no income on Saturday or Sunday.</p>
    </div>
  );
}
