import { ArrowUpRight, Coins, Crown, Gift, RotateCw, Trophy, UserPlus, Users, Wallet } from "lucide-react";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type LedgerRow = { id: string; type: string; amount: string; cut: string; level: number | null; note: string | null; releaseOn: string | null; releasedAt: Date | null; createdAt: Date; cpName: string | null; cpSerial: number | null };
export const KIND: Record<string, { title: string; icon: typeof Coins; color: string }> = {
  direct_income: { title: "Referral bonus", icon: UserPlus, color: "#22c55e" },
  spin_roi: { title: "Daily spin", icon: RotateCw, color: "#f5c542" },
  level_income: { title: "Team spin income", icon: Users, color: "#60a5fa" },
  reward: { title: "Team reward", icon: Trophy, color: "#f59e0b" },
  salary: { title: "Daily salary", icon: Coins, color: "#34d399" },
  royalty: { title: "Weekly royalty", icon: Crown, color: "#c084fc" },
  pool: { title: "Pool share", icon: Coins, color: "#38bdf8" },
  bonanza: { title: "Bonanza", icon: Gift, color: "#fb7185" },
  withdrawal: { title: "Withdrawal requested", icon: ArrowUpRight, color: "#f87171" },
  withdrawal_green: { title: "Moved to your Green Wallet", icon: Wallet, color: "#4ade80" },
  withdrawal_pool: { title: "Added to the pool", icon: Coins, color: "#94a3b8" },
  adjustment: { title: "Adjustment or refund", icon: Coins, color: "#94a3b8" },
};

/** The income kind, in the words members use: which of the 8 incomes this is. */
function sourceTag(r: LedgerRow): string | null {
  switch (r.type) {
    case "spin_roi": return "MY SPIN · ROI";
    case "level_income": return `ROI OF ROI · LEVEL ${r.level ?? ""}`.trim();
    case "direct_income": return "DIRECT INCOME";
    case "salary": return "SALARY";
    case "royalty": return "ROYALTY";
    case "reward": return "REWARD";
    case "pool": return "POOL";
    case "bonanza": return "BONANZA";
    case "withdrawal": return "WITHDRAWAL";
    case "withdrawal_green": return "GREEN WALLET";
    case "withdrawal_pool": return "POOL";
    default: return null;
  }
}

function describe(r: LedgerRow, levelPercents: number[], directPercent: number): string {
  switch (r.type) {
    case "direct_income": return `${directPercent}% of the package they bought`;
    case "spin_roi": return "Your spin for the day";
    case "level_income": return `${r.level === 1 ? "Someone you invited (level 1)" : `Level ${r.level} in your team`}. You earn ${levelPercents[(r.level ?? 1) - 1] ?? 0}% of their spin`;
    case "reward": return r.note ?? "You reached a new reward step";
    case "salary": return r.note ?? "Salary for your reward step";
    case "royalty": return r.note ?? "Royalty for your reward step";
    case "pool": return "Your share of the pool";
    case "bonanza": return r.note ?? "Campaign bonus";
    case "withdrawal": return "Taken from your balance; paid out on the payout Monday";
    case "withdrawal_green": return "10% of your withdrawal, kept for top-ups";
    case "withdrawal_pool": return "10% of your withdrawal, shared with qualified members";
    default: return r.note ?? "";
  }
}

export function IncomeRow({ r, levelPercents, directPercent }: { r: LedgerRow; levelPercents: number[]; directPercent: number }) {
  const k = KIND[r.type] ?? { title: r.type.replace(/_/g, " "), icon: Coins, color: "#94a3b8" };
  const Icon = k.icon;
  const amount = Number(r.amount);
  const info = r.type === "withdrawal_green" || r.type === "withdrawal_pool";
  const held = !r.releasedAt && !!r.releaseOn;
  const cut = Number(r.cut);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 2px", borderTop: "1px solid var(--border)" }}>
      <span style={{ flex: "0 0 40px", height: 40, borderRadius: 12, display: "grid", placeItems: "center", background: `${k.color}1f`, border: `1px solid ${k.color}55`, color: k.color }}>
        <Icon size={18} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 700, fontSize: 14 }}>{k.title}</span>
          {sourceTag(r) && <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: ".06em", padding: "2px 8px", borderRadius: 6, color: k.color, background: `${k.color}1f`, border: `1px solid ${k.color}55` }}>{sourceTag(r)}</span>}
        </div>
        {r.cpName && (
          <div style={{ fontSize: 13, marginTop: 3 }}>
            <span style={{ color: "var(--faint)" }}>From </span>
            <b>{r.cpName}</b>
            {r.cpSerial != null && <span style={{ color: "var(--faint)", fontSize: 12 }}> #{r.cpSerial}</span>}
          </div>
        )}
        <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>{describe(r, levelPercents, directPercent)}</div>
        {cut > 0 && <div style={{ fontSize: 11.5, color: "#f59e0b", marginTop: 2 }}>${cut.toFixed(2)} was over your earning limit and not paid</div>}
        <div style={{ fontSize: 11.5, color: "var(--faint)", marginTop: 2 }}>{r.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}</div>
      </div>
      <div style={{ textAlign: "right", flex: "0 0 auto" }}>
        <div className="tnum" style={{ fontSize: 16, fontWeight: 800, color: info ? "var(--muted)" : amount < 0 ? "#f87171" : "#22c55e" }}>
          {info ? "" : amount < 0 ? "−" : "+"}{usd(Math.abs(amount))}
        </div>
        {!info && (
          <span style={{ display: "inline-block", marginTop: 4, fontSize: 11, fontWeight: 700, padding: "2px 9px", borderRadius: 999, color: held ? "#f59e0b" : "#22c55e", border: `1px solid ${held ? "#f59e0b55" : "#22c55e55"}` }}>
            {held ? `Pays out ${new Date(r.releaseOn + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : "In your balance"}
          </span>
        )}
      </div>
    </div>
  );
}

