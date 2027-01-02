import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { isOldPlanOnly } from "@/lib/newPlan/scope";
import { loadConfig } from "@/lib/newPlan/core";
import { getIncomeReport, isIncomeType, PAGE_SIZE, type IncomeType } from "@/lib/newPlan/income";
import { IncomeRow, KIND } from "@/components/np/IncomeRow";

export const dynamic = "force-dynamic";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const LABEL: Record<IncomeType, { name: string; what: string }> = {
  spin_roi: { name: "My spin (ROI)", what: "What your own daily spin paid you" },
  level_income: { name: "ROI of ROI", what: "Your share of your team's spins, 15 levels deep" },
  direct_income: { name: "Direct income", what: "A percentage of the package of each person you invite" },
  salary: { name: "Salary", what: "Daily salary from your reward step" },
  royalty: { name: "Royalty", what: "Weekly royalty from your reward step" },
  reward: { name: "Reward", what: "One-time reward for reaching a step" },
  pool: { name: "Pool share", what: "Your share of the company pool" },
  bonanza: { name: "Bonanza", what: "Special campaign bonuses" },
};

export default async function IncomePage({ searchParams }: { searchParams: Promise<{ type?: string; page?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (await isOldPlanOnly(s.uid)) redirect("/dashboard");
  const sp = await searchParams;
  const type = isIncomeType(sp.type) ? sp.type : null;
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const [rep, cfg] = await Promise.all([getIncomeReport(s.uid, type, page), loadConfig()]);
  const pages = Math.max(1, Math.ceil(rep.count / PAGE_SIZE));
  const href = (t: IncomeType | null, p = 1) => `/dashboard/new-plan/income${t || p > 1 ? "?" : ""}${[t ? `type=${t}` : "", p > 1 ? `page=${p}` : ""].filter(Boolean).join("&")}`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <section className="card" style={{ padding: 20 }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 18 }}>My income</h2>
        <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--muted)" }}>Every income you earn on the new plan, split by type: how much each paid you, and when. Tap a card to see only that income.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
          <Link href={href(null)} className="card" style={{ padding: 14, textDecoration: "none", color: "inherit", border: !type ? "1.5px solid var(--gold-bright)" : undefined }}>
            <div style={{ fontSize: 12, color: "var(--faint)" }}>All incomes</div>
            <div className="tnum" style={{ fontSize: 22, fontWeight: 800, marginTop: 2 }}>{usd(rep.total)}</div>
            <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 3 }}>In balance {usd(rep.paid)} · Coming {usd(rep.held)}</div>
          </Link>
          {rep.cards.map((c) => {
            const k = KIND[c.type];
            const Icon = k.icon;
            const on = type === c.type;
            return (
              <Link key={c.type} href={href(c.type)} className="card" style={{ padding: 14, textDecoration: "none", color: "inherit", border: on ? `1.5px solid ${k.color}` : undefined, opacity: c.count === 0 && !on ? 0.7 : 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 26, height: 26, borderRadius: 8, display: "grid", placeItems: "center", background: `${k.color}1f`, border: `1px solid ${k.color}55`, color: k.color }}><Icon size={14} /></span>
                  <span style={{ fontSize: 12.5, fontWeight: 700 }}>{LABEL[c.type].name}</span>
                </div>
                <div className="tnum" style={{ fontSize: 22, fontWeight: 800, marginTop: 8, color: c.total > 0 ? k.color : "var(--faint)" }}>{usd(c.total)}</div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 3 }}>
                  {c.count === 0 ? "Nothing earned yet" : `${c.count} ${c.count === 1 ? "credit" : "credits"} · last ${c.last ? fmt(c.last) : ""}`}
                </div>
                {c.count > 0 && <div style={{ fontSize: 11.5, color: "var(--faint)" }}>In balance {usd(c.paid)} · Coming {usd(c.held)}</div>}
              </Link>
            );
          })}
        </div>
      </section>

      <section className="card" style={{ padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>{type ? LABEL[type].name : "All incomes"} <span style={{ color: "var(--faint)", fontWeight: 400, fontSize: 13 }}>({rep.count})</span></h2>
          {type && <Link href={href(null)} style={{ fontSize: 12.5, color: "var(--gold-bright)" }}>Show all</Link>}
        </div>
        {type && <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--muted)" }}>{LABEL[type].what}.</p>}
        <div style={{ marginTop: 10 }}>
          {rep.rows.length === 0 ? (
            <p style={{ color: "var(--muted)", fontSize: 14 }}>Nothing here yet. Your spin income appears after your first spin.</p>
          ) : (
            rep.rows.map((r) => <IncomeRow key={r.id} r={r} levelPercents={cfg.levelPercents} directPercent={cfg.settings.directPercent} />)
          )}
        </div>
        {pages > 1 && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, fontSize: 13 }}>
            {page > 1 ? <Link className="btn" href={href(type, page - 1)}>← Newer</Link> : <span />}
            <span style={{ color: "var(--faint)" }}>Page {page} of {pages}</span>
            {page < pages ? <Link className="btn" href={href(type, page + 1)}>Older →</Link> : <span />}
          </div>
        )}
      </section>
    </div>
  );
}
