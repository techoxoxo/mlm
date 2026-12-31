import type { CSSProperties, ReactNode } from "react";

export const money = (n: number | string | null | undefined, d = 2) =>
  `$${Number(n ?? 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: d })}`;

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: "gold" | "good" | "warn" }) {
  const color = tone === "good" ? "#22c55e" : tone === "warn" ? "#f59e0b" : "var(--gold-bright)";
  return (
    <div className="card" style={{ padding: 18 }}>
      <div style={{ color: "var(--muted)", fontSize: 13 }}>{label}</div>
      <div className="mono" style={{ fontSize: 26, fontWeight: 700, color }}>{value}</div>
      {hint && <div style={{ color: "var(--faint)", fontSize: 12, marginTop: 2 }}>{hint}</div>}
    </div>
  );
}

export const grid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 14 };
export const stack: CSSProperties = { display: "flex", flexDirection: "column", gap: 22 };

export function Card({ title, hint, children, right }: { title?: string; hint?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="card" style={{ padding: 22 }}>
      {(title || right) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <div>
            {title && <h3 style={{ margin: 0, fontSize: 16 }}>{title}</h3>}
            {hint && <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: 13, maxWidth: 560 }}>{hint}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

const th: CSSProperties = { textAlign: "left", fontSize: 11.5, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--faint)", padding: "8px 10px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
const td: CSSProperties = { padding: "10px", borderBottom: "1px solid var(--border)", fontSize: 13.5, verticalAlign: "middle" };

export function Table({ head, rows, empty = "Nothing here yet" }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <p style={{ color: "var(--faint)", fontSize: 13, margin: 0 }}>{empty}</p>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{head.map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={td}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Badge({ children, tone }: { children: ReactNode; tone?: "good" | "warn" | "bad" | "muted" }) {
  const c = tone === "good" ? "#22c55e" : tone === "warn" ? "#f59e0b" : tone === "bad" ? "#ef4444" : "var(--muted)";
  return <span style={{ fontSize: 11.5, fontWeight: 700, color: c, border: `1px solid ${c}55`, borderRadius: 999, padding: "2px 9px", whiteSpace: "nowrap" }}>{children}</span>;
}

/** Plain-language help, folded away until opened. */
export function Advanced({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="card" style={{ padding: "14px 22px" }}>
      <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 15, listStyle: "none" }}>{title} <span style={{ color: "var(--faint)", fontWeight: 400, fontSize: 12.5 }}>(click to open)</span></summary>
      <div style={{ marginTop: 14 }}>{children}</div>
    </details>
  );
}

/** A to-do line: what needs doing, how many, and where to go. */
export function Todo({ label, count, href, cta, done }: { label: string; count: number | string; href: string; cta: string; done: string }) {
  const n = Number(count);
  return (
    <a href={href} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 14px", borderRadius: 12, border: `1px solid ${n ? "rgba(245,158,11,.5)" : "var(--border)"}`, background: n ? "rgba(245,158,11,.08)" : "rgba(34,197,94,.05)" }}>
      <span style={{ fontSize: 14 }}>{n ? <><b>{count}</b> {label}</> : <span style={{ color: "var(--muted)" }}>✓ {done}</span>}</span>
      {n ? <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--gold)" }}>{cta} →</span> : null}
    </a>
  );
}
