import type { TreeNode } from "@/lib/newPlan/tree";
import { EmailReveal } from "./EmailReveal";

const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const code = (s: number) => (s > 0 ? `#${s}` : "not started");

function Node({ n, open, showEmail }: { n: TreeNode; open: boolean; showEmail?: boolean }) {
  const label = (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <b>{n.name}</b>
      <span style={{ color: "var(--faint)", fontSize: 12 }}>{code(n.serial)}</span>
      {showEmail && n.email && <EmailReveal email={n.email} compact />}
      {n.depth > 0 && <span style={{ fontSize: 11, color: "var(--muted)", border: "1px solid var(--border)", borderRadius: 999, padding: "1px 8px" }}>Level {n.depth}</span>}
      {n.pkg > 0 ? <span style={{ fontSize: 12, color: "#22c55e", fontWeight: 700 }}>{money(n.pkg)}</span> : <span style={{ fontSize: 12, color: "#f59e0b" }}>no package yet</span>}
      {n.working && <span style={{ fontSize: 11, color: "var(--gold-bright)" }}>working</span>}
      {n.step > 0 && <span style={{ fontSize: 11, color: "var(--gold-bright)" }}>step {n.step}</span>}
      {n.frozen && <span style={{ fontSize: 11, color: "#ef4444" }}>frozen</span>}
      {n.children.length > 0 && <span style={{ fontSize: 11, color: "var(--faint)" }}>{n.children.length} direct</span>}
    </span>
  );
  if (!n.children.length) return <div style={{ padding: "5px 0 5px 18px" }}>{label}</div>;
  return (
    <details open={open} style={{ padding: "3px 0" }}>
      <summary style={{ cursor: "pointer", padding: "3px 0" }}>{label}</summary>
      <div style={{ marginLeft: 14, paddingLeft: 12, borderLeft: "1px solid var(--border)" }}>
        {n.children.map((c) => <Node key={c.id} n={c} open={false} showEmail={showEmail} />)}
      </div>
    </details>
  );
}

export function TreeView({ root, showEmail = false }: { root: TreeNode; showEmail?: boolean }) {
  return <div style={{ fontSize: 13.5 }}><Node n={root} open showEmail={showEmail} /></div>;
}

export function LevelTable({ perLevel, active }: { perLevel: number[]; active: number[] }) {
  if (!perLevel.length) return null;
  return (
    <div style={{ overflowX: "auto", marginBottom: 16 }}>
      <table style={{ borderCollapse: "collapse", fontSize: 12.5 }}>
        <thead><tr><th style={th}>Level</th>{perLevel.map((_, i) => <th key={i} style={th}>{i + 1}</th>)}</tr></thead>
        <tbody>
          <tr><td style={td}>People</td>{perLevel.map((n, i) => <td key={i} style={td}>{n ?? 0}</td>)}</tr>
          <tr><td style={td}>With a package</td>{perLevel.map((_, i) => <td key={i} style={td}>{active[i] ?? 0}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}
const th: React.CSSProperties = { textAlign: "left", padding: "4px 12px", color: "var(--faint)", fontWeight: 600, borderBottom: "1px solid var(--border)" };
const td: React.CSSProperties = { padding: "4px 12px", borderBottom: "1px solid var(--border)" };
