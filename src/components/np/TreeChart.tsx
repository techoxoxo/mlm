import Link from "next/link";
import type { TreeNode } from "@/lib/newPlan/tree";
import { EmailReveal } from "./EmailReveal";

const code = (s: number) => (s > 0 ? `#${s}` : "not started");
const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

export function subtreeSize(n: TreeNode): number {
  return n.children.reduce((a, c) => a + 1 + subtreeSize(c), 0);
}
export function findNode(n: TreeNode, id: string): TreeNode | null {
  if (n.id === id) return n;
  for (const c of n.children) { const f = findNode(c, id); if (f) return f; }
  return null;
}
/** Path from `top` down to the node with `id` (inclusive), or null. */
export function pathTo(top: TreeNode, id: string): TreeNode[] | null {
  if (top.id === id) return [top];
  for (const c of top.children) { const p = pathTo(c, id); if (p) return [top, ...p]; }
  return null;
}

const CSS = `
.tc{display:flex;justify-content:flex-start;min-width:max-content;padding:8px 4px 20px}
.tc ul{display:flex;justify-content:center;padding-top:26px;position:relative;margin:0;padding-left:0;list-style:none}
.tc>ul{padding-top:0}
.tc li{display:flex;flex-direction:column;align-items:center;position:relative;padding:26px 7px 0;list-style:none}
.tc>ul>li{padding-top:0}
.tc li::before,.tc li::after{content:"";position:absolute;top:0;right:50%;width:50%;height:26px;border-top:2px solid rgba(148,163,184,.4)}
.tc li::after{right:auto;left:50%;border-left:2px solid rgba(148,163,184,.4)}
.tc>ul>li::before,.tc>ul>li::after{display:none}
.tc li:only-child::before,.tc li:only-child::after{display:none}
.tc li:only-child{padding-top:26px}
.tc li:first-child::before,.tc li:last-child::after{border:0 none}
.tc li:last-child::before{border-right:2px solid rgba(148,163,184,.4);border-radius:0 10px 0 0}
.tc li:first-child::after{border-radius:10px 0 0 0}
.tc ul ul::before{content:"";position:absolute;top:0;left:50%;border-left:2px solid rgba(148,163,184,.4);height:26px}
.tc-node{width:158px;border-radius:14px;padding:10px 10px 9px;text-align:center;border:1px solid var(--border);background:rgba(255,255,255,.035);text-decoration:none;color:inherit;display:block;position:relative;transition:transform .15s,border-color .15s}
.tc-node:hover{transform:translateY(-2px);border-color:var(--gold-bright)}
.tc-av{width:38px;height:38px;border-radius:50%;margin:0 auto 6px;display:grid;place-items:center;font-weight:800;font-size:14px}
.tc-more{margin-top:6px;font-size:11px;color:var(--faint)}
`;

function Card({ n, hrefFor, isFocus, hiddenBelow, showEmail }: { n: TreeNode; hrefFor: (id: string) => string; isFocus: boolean; hiddenBelow: number; showEmail?: boolean }) {
  const active = n.pkg > 0;
  const c = n.frozen ? "#ef4444" : active ? "#22c55e" : "#f59e0b";
  return (
    <Link href={hrefFor(n.id)} className="tc-node" style={{ borderColor: isFocus ? "var(--gold-bright)" : `${c}55`, borderTop: `3px solid ${c}`, boxShadow: isFocus ? "0 0 0 1px var(--gold-bright), 0 10px 26px rgba(245,197,66,.18)" : undefined }}>
      <div className="tc-av" style={{ background: `${c}22`, border: `1px solid ${c}66`, color: c }}>{initials(n.name)}</div>
      <div style={{ fontWeight: 800, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.name}</div>
      <div style={{ fontSize: 11, color: "var(--faint)" }}>{code(n.serial)}</div>
      {showEmail && n.email && <EmailReveal email={n.email} />}
      <div style={{ fontSize: 13, fontWeight: 800, marginTop: 4, color: c }}>{n.frozen ? "Frozen" : active ? money(n.pkg) : "No package yet"}</div>
      <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 2 }}>
        {n.depth > 0 ? `Level ${n.depth}` : "Top"}{n.working ? " · working" : ""}{n.step > 0 ? ` · step ${n.step}` : ""}
      </div>
      {hiddenBelow > 0 && <div className="tc-more">+{hiddenBelow} below. Click to open</div>}
    </Link>
  );
}

function Branch({ n, levels, hrefFor, focusId, showEmail }: { n: TreeNode; levels: number; hrefFor: (id: string) => string; focusId: string; showEmail?: boolean }) {
  const showKids = levels > 0 && n.children.length > 0;
  return (
    <li>
      <Card n={n} hrefFor={hrefFor} isFocus={n.id === focusId} hiddenBelow={showKids ? 0 : subtreeSize(n)} showEmail={showEmail} />
      {showKids && (
        <ul>{n.children.map((c) => <Branch key={c.id} n={c} levels={levels - 1} hrefFor={hrefFor} focusId={focusId} showEmail={showEmail} />)}</ul>
      )}
    </li>
  );
}

/** A real hierarchy chart: the focused member on top, their team below with connecting lines, `levels` levels deep. */
export function TreeChart({ focus, levels = 3, hrefFor, showEmail = false }: { focus: TreeNode; levels?: number; hrefFor: (id: string) => string; showEmail?: boolean }) {
  return (
    <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 16, background: "rgba(255,255,255,.015)", padding: "18px 14px 4px" }}>
      <style>{CSS}</style>
      <div className="tc"><ul><Branch n={focus} levels={levels} hrefFor={hrefFor} focusId={focus.id} showEmail={showEmail} /></ul></div>
    </div>
  );
}

export function Legend() {
  const item = (c: string, t: string) => (<span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: c, display: "inline-block" }} />{t}</span>);
  return <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12, color: "var(--muted)", margin: "0 0 12px" }}>{item("#22c55e", "Has a package")}{item("#f59e0b", "No package yet")}{item("#ef4444", "Frozen")}<span>Click any person to open their team.</span></div>;
}

export function Crumbs({ path, hrefFor }: { path: TreeNode[]; hrefFor: (id: string) => string }) {
  if (path.length < 2) return null;
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 13, margin: "0 0 12px" }}>
      {path.map((p, i) => (
        <span key={p.id} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {i > 0 && <span style={{ color: "var(--faint)" }}>/</span>}
          {i < path.length - 1 ? <Link href={hrefFor(p.id)} style={{ color: "var(--gold-bright)" }}>{p.name}</Link> : <b>{p.name}</b>}
        </span>
      ))}
    </div>
  );
}
