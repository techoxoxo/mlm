import Link from "next/link";
import type { Cell, Col, Range, ReportData, ReportDef } from "@/lib/newPlan/reports";

const fmtDate = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
function show(v: Cell, c: Col) {
  if (v === null || v === "") return "–";
  if (v instanceof Date) return fmtDate(v);
  if (c.type === "money" && typeof v === "number") return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return String(v);
}

export const PAGE_SIZES = [10, 25, 50, 100];
export type OpenReport = { key: string; data: ReportData; page: number; size: number };

/** Simple reports page: pick a period, open a report to read it page by page, download it as an Excel file. */
export function ReportsPanel({ base, defs, counts, open, range, today }: { base: string; defs: ReportDef[]; counts: Record<string, number>; open: OpenReport | null; range: Range; today: string }) {
  const rangeQ = (r: Range) => [r.from ? `from=${r.from}` : "", r.to ? `to=${r.to}` : ""].filter(Boolean).join("&");
  const url = (extra: string, r: Range = range, hash = "") => { const q = [rangeQ(r), extra].filter(Boolean).join("&"); return `${base}${q ? "?" + q : ""}${hash}`; };
  const y = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastDay = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const pm = mo === 1 ? { y: y - 1, m: 12 } : { y, m: mo - 1 };
  const presets: [string, Range][] = [
    ["This month", { from: `${y}-${pad(mo)}-01`, to: today }],
    ["Last month", { from: `${pm.y}-${pad(pm.m)}-01`, to: `${pm.y}-${pad(pm.m)}-${pad(lastDay(pm.y, pm.m))}` }],
    ["All time", { from: null, to: null }],
  ];
  const active = (r: Range) => (r.from ?? "") === (range.from ?? "") && (r.to ?? "") === (range.to ?? "");
  const dl = (key: string) => `${base}/download?report=${key}${rangeQ(range) ? "&" + rangeQ(range) : ""}`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <section className="card" style={{ padding: 20 }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 18 }}>Reports</h2>
        <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--muted)" }}>Pick a period, then <b>Open</b> a report to read it page by page, or press <b>Download Excel</b> to get every row. The period applies to reports that have dates; the rest always show everything.</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {presets.map(([label, r]) => (
            <Link key={label} href={url(open ? `open=${open.key}` : "", r)} className="btn" style={{ fontSize: 12.5, padding: "5px 14px", borderColor: active(r) ? "var(--gold-bright)" : undefined }}>{label}</Link>
          ))}
        </div>
        <form method="get" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
          {open && <input type="hidden" name="open" value={open.key} />}
          <label>From <input className="input" type="date" name="from" defaultValue={range.from ?? ""} style={{ width: 160 }} /></label>
          <label>To <input className="input" type="date" name="to" defaultValue={range.to ?? ""} style={{ width: 160 }} /></label>
          <button className="btn" type="submit">Show</button>
          <span style={{ color: "var(--faint)" }}>{range.from || range.to ? `Showing ${range.from ?? "the start"} to ${range.to ?? "today"}` : "Showing all time"}</span>
        </form>
      </section>

      {defs.map((def) => {
        const isOpen = open?.key === def.key;
        const total = counts[def.key] ?? 0;
        const pages = isOpen ? Math.max(1, Math.ceil(open!.data.rows.length / open!.size)) : 1;
        const page = isOpen ? Math.min(open!.page, pages) : 1;
        const from = isOpen ? (page - 1) * open!.size : 0;
        const slice = isOpen ? open!.data.rows.slice(from, from + open!.size) : [];
        const pg = (p: number) => url(`open=${def.key}&page=${p}&size=${open?.size ?? 25}`, range, `#${def.key}`);
        return (
          <section key={def.key} id={def.key} className="card" style={{ padding: 20, scrollMarginTop: 80 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0, flex: "1 1 320px" }}>
                <h3 style={{ margin: 0, fontSize: 16 }}>{def.title} <span style={{ color: "var(--faint)", fontWeight: 400, fontSize: 13 }}>({total} {total === 1 ? "row" : "rows"})</span></h3>
                <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--muted)" }}>{def.what}{def.ranged ? "" : " (not affected by the period)"}</p>
              </div>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <Link href={isOpen ? url("", range, `#${def.key}`) : url(`open=${def.key}&page=1&size=${open?.size ?? 25}`, range, `#${def.key}`)} className="btn" scroll={false}>{isOpen ? "Close ▴" : "Open ▾"}</Link>
                <a href={dl(def.key)} className="btn btn-primary" style={{ whiteSpace: "nowrap" }}>⬇ Download Excel</a>
              </div>
            </div>

            {isOpen && (
              slice.length === 0 ? (
                <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--faint)" }}>Nothing in this period.</p>
              ) : (
                <div style={{ marginTop: 14 }}>
                  <div style={{ overflowX: "auto", maxHeight: 560, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 12 }}>
                    <table style={{ width: "100%", fontSize: 12.5, borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ textAlign: "left", color: "var(--faint)" }}>
                          <th style={{ padding: "8px 10px", position: "sticky", top: 0, background: "var(--card-solid, var(--bg, #0b0a14))", fontWeight: 600 }}>#</th>
                          {open!.data.columns.map((c) => <th key={c.header} style={{ padding: "8px 12px 8px 0", whiteSpace: "nowrap", fontWeight: 600, position: "sticky", top: 0, background: "var(--card-solid, var(--bg, #0b0a14))" }}>{c.header}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {slice.map((r, i) => (
                          <tr key={i} style={{ borderTop: "1px solid var(--border)" }}>
                            <td style={{ padding: "7px 10px", color: "var(--faint)" }}>{from + i + 1}</td>
                            {r.map((v, j) => <td key={j} style={{ padding: "7px 12px 7px 0", whiteSpace: "nowrap", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis" }}>{show(v, open!.data.columns[j])}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 12, fontSize: 13 }}>
                    <span style={{ color: "var(--muted)" }}>Showing {from + 1}–{from + slice.length} of {open!.data.rows.length}</span>
                    <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ color: "var(--faint)" }}>Rows per page</span>
                      {PAGE_SIZES.map((s) => (
                        <Link key={s} scroll={false} href={url(`open=${def.key}&page=1&size=${s}`, range, `#${def.key}`)} className="btn" style={{ fontSize: 12, padding: "3px 10px", borderColor: s === open!.size ? "var(--gold-bright)" : undefined }}>{s}</Link>
                      ))}
                    </span>
                    {pages > 1 && (
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        {page > 1 ? <Link scroll={false} className="btn" href={pg(1)} style={{ padding: "3px 10px" }}>« First</Link> : <span className="btn" style={{ padding: "3px 10px", opacity: 0.35 }}>« First</span>}
                        {page > 1 ? <Link scroll={false} className="btn" href={pg(page - 1)} style={{ padding: "3px 10px" }}>‹ Prev</Link> : <span className="btn" style={{ padding: "3px 10px", opacity: 0.35 }}>‹ Prev</span>}
                        <span style={{ color: "var(--muted)", padding: "0 6px" }}>Page {page} of {pages}</span>
                        {page < pages ? <Link scroll={false} className="btn" href={pg(page + 1)} style={{ padding: "3px 10px" }}>Next ›</Link> : <span className="btn" style={{ padding: "3px 10px", opacity: 0.35 }}>Next ›</span>}
                        {page < pages ? <Link scroll={false} className="btn" href={pg(pages)} style={{ padding: "3px 10px" }}>Last »</Link> : <span className="btn" style={{ padding: "3px 10px", opacity: 0.35 }}>Last »</span>}
                      </span>
                    )}
                  </div>
                </div>
              )
            )}
          </section>
        );
      })}
    </div>
  );
}
