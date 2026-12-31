"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Res = { ok: true; message?: string } | { ok: false; error: string };

const box: React.CSSProperties = { display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" };

/** A button that asks for the master password before running a (bound) server action. */
export function MasterButton({
  label,
  action,
  danger,
  askNote,
  small,
}: {
  label: string;
  action: (masterPassword: string, note?: string) => Promise<Res>;
  danger?: boolean;
  askNote?: string; // when set, also asks for a reason (e.g. rejecting a withdrawal)
  small?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const go = () =>
    start(async () => {
      const r = await action(pw, askNote ? note : undefined);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setMsg(null); setOpen(false); setPw(""); setNote("");
      router.refresh();
    });

  const btn: React.CSSProperties = { padding: small ? "5px 10px" : "9px 16px", fontSize: small ? 12 : 13, fontWeight: 700, borderRadius: 8, cursor: "pointer", border: `1px solid ${danger ? "rgba(239,68,68,.4)" : "var(--border)"}`, background: danger ? "rgba(239,68,68,.08)" : "rgba(255,255,255,.05)", color: danger ? "#ef4444" : "inherit" };
  if (!open) return <button type="button" style={btn} onClick={() => setOpen(true)}>{label}</button>;
  return (
    <span style={box}>
      {askNote && <input className="input" placeholder={askNote} value={note} onChange={(e) => setNote(e.target.value)} style={{ width: 160, padding: "6px 8px" }} />}
      <input className="input" type="password" autoFocus placeholder="Master password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} style={{ width: 150, padding: "6px 8px" }} />
      <button type="button" style={btn} disabled={pending || !pw} onClick={go}>{pending ? "…" : "Confirm"}</button>
      <button type="button" style={{ ...btn, border: "none", background: "transparent", color: "var(--faint)" }} onClick={() => { setOpen(false); setMsg(null); }}>Cancel</button>
      {msg && <span style={{ fontSize: 12, color: msg.ok ? "#22c55e" : "#ef4444", flexBasis: "100%" }}>{msg.text}</span>}
    </span>
  );
}

/** A form whose submit needs the master password (settings, bonanza). */
export function MasterForm({ action, submitLabel, children }: { action: (form: FormData) => Promise<Res>; submitLabel: string; children: React.ReactNode }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        start(async () => {
          const r = await action(form);
          setMsg(r.ok ? { ok: true, text: r.message ?? "Saved" } : { ok: false, text: r.error });
          if (r.ok) router.refresh();
        });
      }}
    >
      {children}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
        <input className="input" type="password" name="masterPassword" required placeholder="Master password" style={{ width: 200 }} />
        <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : submitLabel}</button>
        {msg && <span style={{ fontSize: 13, color: msg.ok ? "#22c55e" : "#ef4444" }}>{msg.text}</span>}
      </div>
    </form>
  );
}
