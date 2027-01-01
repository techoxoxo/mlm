"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";

/** Search that runs by itself as you type (debounced), so there is no Search button to press. */
export function SearchBox({ initial, placeholder, maxWidth = 300 }: { initial: string; placeholder: string; maxWidth?: number }) {
  const router = useRouter();
  const path = usePathname();
  const [value, setValue] = useState(initial);
  const [pending, start] = useTransition();
  const last = useRef(initial);

  const go = (v: string) => {
    const q = v.trim();
    if (q === last.current) return;
    last.current = q;
    start(() => router.replace(q ? `${path}?q=${encodeURIComponent(q)}` : path, { scroll: false }));
  };

  useEffect(() => {
    const t = setTimeout(() => go(value), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <form onSubmit={(e) => { e.preventDefault(); go(value); }} style={{ marginBottom: 14, display: "flex", gap: 10, alignItems: "center" }}>
      <input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} style={{ maxWidth, width: "100%" }} type="search" aria-label="Search" />
      <span style={{ fontSize: 12, color: "var(--faint)", minWidth: 70 }}>{pending ? "Searching…" : ""}</span>
    </form>
  );
}
