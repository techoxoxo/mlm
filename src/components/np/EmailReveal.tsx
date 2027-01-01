"use client";
import { useState } from "react";

/** Email hidden until clicked. Used on the admin tree only; members never receive the email at all. */
export function EmailReveal({ email, compact = false }: { email: string; compact?: boolean }) {
  const [show, setShow] = useState(false);
  const stop = (e: React.SyntheticEvent) => { e.preventDefault(); e.stopPropagation(); };
  if (show) {
    return (
      <span onClick={stop} style={{ fontSize: 11, color: "var(--muted)", wordBreak: "break-all", userSelect: "all", display: "block", marginTop: compact ? 0 : 3 }} title="Click to hide" >
        {email}{" "}
        <button type="button" onClick={(e) => { stop(e); setShow(false); }} style={{ background: "none", border: 0, color: "var(--faint)", cursor: "pointer", fontSize: 11, padding: 0 }}>hide</button>
      </span>
    );
  }
  return (
    <button type="button" onClick={(e) => { stop(e); setShow(true); }} style={{ background: "none", border: "1px dashed var(--border)", borderRadius: 999, color: "var(--muted)", cursor: "pointer", fontSize: 10.5, padding: "1px 8px", marginTop: compact ? 0 : 4 }}>
      ✉ Show email
    </button>
  );
}
