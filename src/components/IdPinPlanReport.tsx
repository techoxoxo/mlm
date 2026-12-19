"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { memberCode } from "@/db/schema";
import type { PlanMemberRow, PlanSummary } from "@/lib/planReport";

const fmt = (v: number) => v.toLocaleString("en-US");
const signed = (v: number) => (v > 0 ? `+${fmt(v)}` : fmt(v));
const GREEN = "#10b981";
const RED = "#ef4444";
const tone = (v: number) => (v > 0 ? GREEN : v < 0 ? RED : "var(--muted)");

type SortKey = "serialNo" | "totalInvested" | "netPayout" | "withdrawn" | "walletBalance" | "memberProfit";

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "totalInvested", label: "Invested" },
  { key: "netPayout", label: "Got paid" },
  { key: "withdrawn", label: "Withdrawn" },
  { key: "walletBalance", label: "In wallet" },
  { key: "memberProfit", label: "Profit / Loss" },
];

function Tile({ label, value, sub, color }: { label: string; value: string; sub: string; color?: string }) {
  return (
    <div className="card" style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>{label}</span>
      <span className="mono" style={{ fontSize: 28, fontWeight: 800, color: color ?? "var(--text)" }}>{value}</span>
      <span style={{ fontSize: 12, color: "var(--faint)" }}>{sub}</span>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 13, fontWeight: strong ? 700 : 400, borderTop: strong ? "1px solid var(--border)" : undefined }}>
      <span>{label}</span>
      <span className="mono">{value}</span>
    </div>
  );
}

export function IdPinPlanReport({ summary: s, members }: { summary: PlanSummary; members: PlanMemberRow[] }) {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("serialNo");
  const [desc, setDesc] = useState(false);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members
      .filter((m) => !q || memberCode(m.serialNo).toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
      .sort((a, b) => (desc ? -1 : 1) * (a[sortKey] - b[sortKey]));
  }, [members, search, sortKey, desc]);

  const totals = useMemo(() => {
    const t = {} as Record<SortKey, number>;
    for (const c of COLUMNS) t[c.key] = rows.reduce((sum, r) => sum + r[c.key], 0);
    return t;
  }, [rows]);

  const sortBy = (k: SortKey) => {
    if (sortKey === k) setDesc(!desc);
    else {
      setSortKey(k);
      setDesc(true);
    }
  };
  const arrow = (k: SortKey) => (sortKey === k ? (desc ? " ▼" : " ▲") : "");
  const royaltyOwed = s.royaltyPoolHeld + s.royaltyReserveHeld;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>ID-PIN plan · {s.members} members</h3>

      {/* The 4 numbers that matter */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
        <Tile label="Money in" value={fmt(s.income.total)} sub="paid by members" />
        <Tile label="Money out" value={fmt(s.spending.total)} sub="paid to members" />
        <Tile label="Profit" value={signed(s.netProfit)} color={tone(s.netProfit)} sub="money in − money out" />
        <Tile label="Profit left for us" value={signed(s.profitLeft)} color={tone(s.profitLeft)} sub={`after ${fmt(royaltyOwed)} royalty still owed`} />
      </div>

      {s.bypassMembers > 0 && (
        <div style={{ fontSize: 12.5, color: "#f59e0b" }}>
          ⚠ {s.bypassMembers} members were activated by admin bypass (no real money). {fmt(s.bypassInvested)} of &quot;Money in&quot; is from them.
        </div>
      )}

      <details className="card" style={{ padding: "12px 20px" }}>
        <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600 }}>See breakdown</summary>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 28, marginTop: 12 }}>
          <div>
            <Row label="ID-PIN fees" value={fmt(s.income.idPinFees)} />
            <Row label="Royalty fees" value={fmt(s.income.royaltyFees)} />
            <Row label="Activation fees" value={fmt(s.income.activationFees)} />
            <Row label="Upgrade fees" value={fmt(s.income.upgradeFees)} />
            {s.income.houseCut > 0 && <Row label="House cut" value={fmt(s.income.houseCut)} />}
            <Row label="Money in" value={fmt(s.income.total)} strong />
          </div>
          <div>
            <Row label="Slot credits" value={fmt(s.spending.slotCredits)} />
            <Row label="Sponsor rewards" value={fmt(s.spending.sponsorRewards)} />
            <Row label="Royalty rewards" value={fmt(s.spending.royaltyRank + s.spending.royaltyReserve)} />
            <Row label="Money out" value={fmt(s.spending.total)} strong />
          </div>
          <div>
            <Row label="Already withdrawn" value={fmt(s.withdrawn)} />
            <Row label="Withdrawal pending" value={fmt(s.pendingWithdrawal)} />
            <Row label="Still in member wallets" value={fmt(s.walletBalance)} />
          </div>
        </div>
      </details>

      {/* Members */}
      <div className="card" style={{ padding: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <h4 style={{ margin: 0, fontSize: 14, marginRight: "auto" }}>Members</h4>
          <div style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid var(--border)", padding: "7px 11px", borderRadius: 8, width: 240 }}>
            <Search size={14} color="var(--muted)" />
            <input
              placeholder="Search code or name"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ background: "none", border: "none", outline: "none", color: "var(--text)", fontSize: 13, width: "100%" }}
            />
          </div>
        </div>

        <div style={{ overflowX: "auto", maxHeight: 560, overflowY: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, fontSize: 13 }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
              <tr>
                <th style={th} onClick={() => sortBy("serialNo")}>Member{arrow("serialNo")}</th>
                {COLUMNS.map((c) => (
                  <th key={c.key} style={{ ...th, textAlign: "right" }} onClick={() => sortBy(c.key)}>
                    {c.label}{arrow(c.key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td style={td}>
                    <Link href={`/admin/users/${m.id}`} className="mono" style={{ fontWeight: 700, color: "var(--gold-bright, #f5c617)" }}>
                      {memberCode(m.serialNo)}
                    </Link>
                    <span style={{ marginLeft: 10, color: "var(--muted)" }}>{m.name}</span>
                  </td>
                  {COLUMNS.map((c) => {
                    const v = m[c.key];
                    const pl = c.key === "memberProfit";
                    return (
                      <td key={c.key} className="mono" style={{ ...td, textAlign: "right", color: pl ? tone(v) : v === 0 ? "var(--faint)" : undefined, fontWeight: pl ? 700 : 400 }}>
                        {pl ? signed(v) : fmt(v)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot style={{ position: "sticky", bottom: 0 }}>
              <tr>
                <td style={{ ...td, ...foot }}>Total ({rows.length})</td>
                {COLUMNS.map((c) => (
                  <td key={c.key} className="mono" style={{ ...td, ...foot, textAlign: "right", color: c.key === "memberProfit" ? tone(totals[c.key]) : undefined }}>
                    {c.key === "memberProfit" ? signed(totals[c.key]) : fmt(totals[c.key])}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
        <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--faint)" }}>
          Profit / Loss: <span style={{ color: GREEN }}>green</span> = member earned more than they put in, <span style={{ color: RED }}>red</span> = member is down (that money is our profit).
        </p>
      </div>
    </div>
  );
}

const th: React.CSSProperties = {
  padding: "10px",
  textAlign: "left",
  fontSize: 12,
  color: "var(--muted)",
  fontWeight: 700,
  borderBottom: "1px solid var(--border)",
  background: "var(--bg-2)",
  whiteSpace: "nowrap",
  cursor: "pointer",
};

const td: React.CSSProperties = {
  padding: "9px 10px",
  borderBottom: "1px solid var(--border)",
  whiteSpace: "nowrap",
};

const foot: React.CSSProperties = {
  fontWeight: 700,
  background: "var(--bg-2)",
  borderTop: "2px solid var(--border)",
};
