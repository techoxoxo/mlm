import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { env } from "@/lib/env";
import { getNpDashboard } from "@/lib/newPlan/dashboard";
import { isEarningDay } from "@/lib/newPlan/rules";
import { GreenForm, PackageForm, SpinCard, WithdrawForm } from "@/components/np/NpClient";

export const dynamic = "force-dynamic";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const TYPE_LABEL: Record<string, string> = {
  direct: "Direct income", spin: "Daily spin", level: "ROI to ROI", reward: "Team reward",
  salary: "Salary", royalty: "Royalty", pool: "Pool share", bonanza: "Bonanza",
};

function Card({ title, children, hint }: { title: string; children: React.ReactNode; hint?: string }) {
  return (
    <section className="card" style={{ padding: 20 }}>
      <h2 style={{ margin: "0 0 4px", fontSize: 16 }}>{title}</h2>
      {hint && <p style={{ margin: "0 0 14px", fontSize: 12.5, color: "var(--faint)" }}>{hint}</p>}
      {!hint && <div style={{ height: 10 }} />}
      {children}
    </section>
  );
}
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ fontSize: 12, color: "var(--faint)" }}>{label}</div>
      <div className="tnum" style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}
function Bar({ pct }: { pct: number }) {
  return (
    <div style={{ height: 10, borderRadius: 6, background: "rgba(255,255,255,.08)", overflow: "hidden" }}>
      <div style={{ width: `${Math.min(100, Math.max(0, pct))}%`, height: "100%", background: "linear-gradient(90deg,#8e24a8,#e6128a)" }} />
    </div>
  );
}

export default async function NewPlanPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const d = await getNpDashboard(session.uid);
  const { cfg, overview: o } = d;

  if (!cfg.enabled && !o) {
    return <Card title="New income plan">The new income plan is coming soon. We will let you know when it opens.</Card>;
  }

  const s = cfg.settings;
  const now = new Date();
  const weekend = !isEarningDay(now, s.timezone);
  const link = `${env.APP_URL ?? ""}/register?ref=${d.me?.referralCode ?? ""}`;
  const capPct = o && o.cap > 0 ? (o.earned / o.cap) * 100 : 0;
  const nextPct = d.next ? (d.counted / d.next.teamBusiness) * 100 : 100;
  const biggest = d.legs[0]?.amount ?? 0;
  const othersSum = d.rawTotal - biggest;
  const limited = biggest > othersSum * 1.5 && d.legs.length > 0;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {!o && (
        <Card title="Get started" hint="Buy your first package to start earning every weekday.">
          <PackageForm min={s.minPackage} max={s.maxPackage} step={s.packageStep} current={0} />
        </Card>
      )}

      {o && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
            <Stat label="Withdrawable" value={usd(o.incomeBalance)} />
            <Stat label="On hold until Monday" value={usd(o.pendingPayout)} sub="Direct income and salary" />
            <Stat label="Green Wallet" value={usd(o.greenBalance)} sub="For package top-ups" />
            <Stat label="Your package" value={usd(o.packageAmount)} sub={o.isWorking ? "Working member (5×)" : "Not yet working (2×)"} />
          </div>

          <Card title="Your earning potential" hint={`Your package can earn up to ${usd(o.cap)} in total (${o.isWorking ? s.capWorking : s.capNonWorking}× your package). ${o.isWorking ? "" : `Bring one direct member who buys a package to unlock up to ${s.capWorking}×.`}`}>
            <Bar pct={capPct} />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginTop: 8, color: "var(--muted)" }}>
              <span>Earned so far {usd(o.earned)}</span>
              <span>Room to earn {usd(o.headroom)}</span>
            </div>
          </Card>

          <Card title="Daily spin" hint="One spin each weekday. Most days pay 0.50%; some days pay up to 1.00%. A day you do not spin earns nothing, and a missed spin cannot be made up later.">
            <SpinCard canSpin={o.canSpinToday} spunToday={o.spunToday} hasPackage={o.packageAmount > 0} weekend={weekend} nextSpinAt={o.nextSpinAt} timezone={o.timezone} />
          </Card>
        </>
      )}

      {o && (
        <Card title="Top up your package" hint={`A top-up adds to your package. Your daily spin grows with it, and your earning potential rises by ${o.isWorking ? s.capWorking : s.capNonWorking}× the amount you add. What you have already earned still counts, so nothing resets.`}>
          <PackageForm min={s.minPackage} max={s.maxPackage} step={s.packageStep} current={o.packageAmount} />
          {o.greenBalance >= 1 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>Or use your Green Wallet ({usd(o.greenBalance)})</div>
              <GreenForm balance={o.greenBalance} />
            </div>
          )}
        </Card>
      )}

      {o && (
        <Card title="Withdraw" hint={`${s.greenWalletPercent + s.poolPercent}% is kept: ${s.greenWalletPercent}% to your Green Wallet and ${s.poolPercent}% to the pool.`}>
          <WithdrawForm balance={o.incomeBalance} min={s.minWithdraw} step={s.withdrawStep} greenPct={s.greenWalletPercent} poolPct={s.poolPercent} />
        </Card>
      )}

      {o && (
        <Card title="Your team and rewards" hint="Your biggest leg counts for at most 60% of the total, so build on every side.">
          <div style={{ fontSize: 14, marginBottom: 8 }}>
            Counted team business: <b>{usd(d.counted)}</b>
            {d.next ? <> · next reward at {usd(d.next.teamBusiness)} ({usd(d.next.reward)})</> : <> · top step reached</>}
          </div>
          <Bar pct={nextPct} />
          {limited && (
            <p style={{ fontSize: 13, color: "#f7a21b", margin: "10px 0 0" }}>
              Your biggest leg is much larger than the rest. Only part of it counts. Grow your other legs to count more.
            </p>
          )}
          <div style={{ overflowX: "auto", marginTop: 14 }}>
            <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
              <thead><tr style={{ textAlign: "left", color: "var(--faint)" }}><th>Step</th><th>Team business</th><th>Reward</th><th>Salary / day</th><th>Royalty / week</th></tr></thead>
              <tbody>
                {cfg.rewardTiers.map((t) => (
                  <tr key={t.step} style={{ opacity: t.step <= d.step ? 1 : 0.6 }}>
                    <td>{t.step <= d.step ? "✓ " : ""}{t.step}</td>
                    <td>{usd(t.teamBusiness)}</td><td>{usd(t.reward)}</td><td>{usd(t.salaryPerDay)}</td><td>{t.royaltyPerWeek ? usd(t.royaltyPerWeek) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {d.legs.length > 0 && (
            <div style={{ marginTop: 14, fontSize: 13 }}>
              <div style={{ color: "var(--faint)", marginBottom: 4 }}>Your legs ({d.directs} direct)</div>
              {d.legs.map((l, i) => (<div key={i} style={{ display: "flex", justifyContent: "space-between" }}><span>{l.name}</span><span className="tnum">{usd(l.amount)}</span></div>))}
            </div>
          )}
        </Card>
      )}

      {o && o.packageAmount > 0 && (
        <Card title="Invite people" hint="Share your link. You earn 5% direct income on each package your referral buys.">
          <input className="input mono" readOnly value={link} style={{ width: "100%" }} />
        </Card>
      )}

      {o && (
        <Card title="Recent income">
          {d.ledger.length === 0 ? <p style={{ color: "var(--faint)", fontSize: 13 }}>Nothing yet.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
                <thead><tr style={{ textAlign: "left", color: "var(--faint)" }}><th>Date</th><th>Type</th><th>Amount</th><th>Status</th></tr></thead>
                <tbody>
                  {d.ledger.map((r) => (
                    <tr key={r.id}>
                      <td>{r.createdAt.toLocaleDateString("en-GB")}</td>
                      <td>{TYPE_LABEL[r.type] ?? r.type}{r.level ? ` (level ${r.level})` : ""}</td>
                      <td className="tnum">{usd(Number(r.amount))}</td>
                      <td>{r.releasedAt || !r.releaseOn ? "Paid in" : `Releases ${r.releaseOn}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {d.withdrawals.length > 0 && (
        <Card title="Your withdrawals">
          <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
            <thead><tr style={{ textAlign: "left", color: "var(--faint)" }}><th>Requested</th><th>Amount</th><th>Status</th><th>Payout</th></tr></thead>
            <tbody>
              {d.withdrawals.map((w) => (
                <tr key={w.id}><td>{w.createdAt.toLocaleDateString("en-GB")}</td><td className="tnum">{usd(Number(w.amount))}</td><td>{w.status}</td><td>{w.payoutOn}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
