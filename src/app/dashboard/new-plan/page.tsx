import { redirect } from "next/navigation";
import { ArrowUpRight, Check, Coins, Crown, Gift, RotateCw, Target, Lock, Trophy, UserPlus, Users, Wallet } from "lucide-react";
import { getSession } from "@/lib/auth";
import { isOldPlanOnly } from "@/lib/newPlan/scope";
import { env } from "@/lib/env";
import { getNpDashboard } from "@/lib/newPlan/dashboard";
import { isEarningDay, spinPhase } from "@/lib/newPlan/rules";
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

type LedgerRow = { id: string; type: string; amount: string; cut: string; level: number | null; note: string | null; releaseOn: string | null; releasedAt: Date | null; createdAt: Date; cpName: string | null; cpSerial: number | null };
const KIND: Record<string, { title: string; icon: typeof Coins; color: string }> = {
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

function IncomeRow({ r, levelPercents, directPercent }: { r: LedgerRow; levelPercents: number[]; directPercent: number }) {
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
        <div style={{ fontSize: 11.5, color: "var(--faint)", marginTop: 2 }}>{r.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</div>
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

export default async function NewPlanPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isOldPlanOnly(session.uid)) redirect("/dashboard");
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
            <Stat label="Withdrawable" value={usd(o.incomeBalance)} sub="Yours now. You can withdraw this" />
            <Stat label="Coming on Monday" value={usd(o.pendingPayout)} sub="Already earned. It joins Withdrawable at the Monday payout" />
            <Stat label="Green Wallet (locked)" value={usd(o.greenBalance)} sub="Saved from your withdrawals. Cannot be withdrawn, only used to top up your package" />
            <Stat label="Your package" value={usd(o.packageAmount)} sub={o.isWorking ? "Working member (5×)" : "Not yet working (2×)"} />
          </div>

          <Card title="Your earning potential" hint={`Your package can earn up to ${usd(o.cap)} in total (${o.isWorking ? s.capWorking : s.capNonWorking}× your package). ${o.isWorking ? "" : `Bring one direct member who buys a package to unlock up to ${s.capWorking}×.`}`}>
            <Bar pct={capPct} />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginTop: 8, color: "var(--muted)" }}>
              <span>Earned so far {usd(o.earned)}</span>
              <span>Room to earn {usd(o.headroom)}</span>
            </div>
          </Card>

          <Card title="Daily spin" hint="One spin each weekday, open from 6:00 AM to 6:00 PM. Most days pay 0.50%; some days pay up to 1.00%. A day you do not spin earns nothing, and a missed spin cannot be made up later.">
            <SpinCard canSpin={o.canSpinToday} spunToday={o.spunToday} hasPackage={o.packageAmount > 0} weekend={weekend} phase={spinPhase(now, s.timezone)} nextSpinAt={o.nextSpinAt} timezone={o.timezone} />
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
        <Card title="Your team and rewards" hint="Grow your team business to climb the reward steps. Each step pays a one-time reward plus a daily salary.">
          {/* where you are, and what you are chasing */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 12, marginBottom: 16 }}>
            <div style={{ borderRadius: 14, padding: 16, border: "1px solid rgba(34,197,94,.4)", background: "rgba(34,197,94,.07)" }}>
              <div style={{ fontSize: 11.5, letterSpacing: ".08em", fontWeight: 800, color: "#22c55e" }}>YOU ARE HERE</div>
              <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{d.step > 0 ? `Step ${d.step}` : "Just starting"}</div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>
                {d.step > 0
                  ? `You earn ${usd(cfg.rewardTiers.find((t) => t.step === d.step)?.salaryPerDay ?? 0)} salary every weekday${(cfg.rewardTiers.find((t) => t.step === d.step)?.royaltyPerWeek ?? 0) > 0 ? ` and ${usd(cfg.rewardTiers.find((t) => t.step === d.step)!.royaltyPerWeek)} royalty a week` : ""}.`
                  : "Reach your first step to start earning a daily salary."}
              </div>
            </div>
            <div style={{ borderRadius: 14, padding: 16, border: "1px solid rgba(245,197,66,.55)", background: "rgba(245,197,66,.08)" }}>
              <div style={{ fontSize: 11.5, letterSpacing: ".08em", fontWeight: 800, color: "#f5c542" }}>YOU ARE CHASING</div>
              {d.next ? (
                <>
                  <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>Step {d.next.step}</div>
                  <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>
                    <b style={{ color: "inherit" }}>{usd(Math.max(0, d.next.teamBusiness - d.counted))}</b> more team business to go. Reward {usd(d.next.reward)}, then {usd(d.next.salaryPerDay)} a day.
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 16, fontWeight: 700, marginTop: 6 }}>You are on the top step</div>
              )}
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6, color: "var(--muted)" }}>
            <span>Counted team business <b style={{ color: "inherit" }}>{usd(d.counted)}</b></span>
            {d.next && <span>Goal {usd(d.next.teamBusiness)}</span>}
          </div>
          <Bar pct={nextPct} />
          {limited && (
            <p style={{ fontSize: 13, color: "#f7a21b", margin: "10px 0 0" }}>
              Your biggest leg is much larger than the rest, so only part of it counts. Grow your other legs to count more.
            </p>
          )}

          {/* the ladder */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 10, marginTop: 18 }}>
            {cfg.rewardTiers.map((t) => {
              const done = t.step < d.step, here = t.step === d.step, goal = d.next?.step === t.step;
              const c = here ? "#22c55e" : goal ? "#f5c542" : done ? "#22c55e" : "var(--border)";
              return (
                <div key={t.step} style={{ position: "relative", borderRadius: 14, padding: "12px 12px 10px", border: `${here || goal ? 2 : 1}px solid ${c}`, background: here ? "rgba(34,197,94,.09)" : goal ? "rgba(245,197,66,.09)" : done ? "rgba(34,197,94,.04)" : "rgba(255,255,255,.02)", opacity: done || here || goal ? 1 : 0.62 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: "var(--muted)" }}>STEP {t.step}</span>
                    {(done || here) && <Check size={15} color="#22c55e" />}
                    {goal && <Target size={15} color="#f5c542" />}
                    {!done && !here && !goal && <Lock size={13} color="var(--faint)" />}
                  </div>
                  <div style={{ fontSize: 17, fontWeight: 800, marginTop: 6 }}>{usd(t.teamBusiness).replace(".00", "")}</div>
                  <div style={{ fontSize: 11.5, color: "var(--faint)" }}>team business</div>
                  <div style={{ fontSize: 12.5, marginTop: 8, lineHeight: 1.5 }}>
                    <div>Reward <b>{usd(t.reward).replace(".00", "")}</b></div>
                    <div>Salary <b>{usd(t.salaryPerDay)}</b>/day</div>
                    {t.royaltyPerWeek > 0 && <div>Royalty <b>{usd(t.royaltyPerWeek).replace(".00", "")}</b>/week</div>}
                  </div>
                  {(here || goal) && (
                    <div style={{ marginTop: 8, fontSize: 10.5, fontWeight: 800, letterSpacing: ".08em", color: here ? "#22c55e" : "#f5c542" }}>{here ? "YOU ARE HERE" : "CHASING NOW"}</div>
                  )}
                </div>
              );
            })}
          </div>

          {/* legs */}
          {d.legs.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                <b style={{ fontSize: 14 }}>Your legs ({d.directs} direct)</b>
                <span style={{ fontSize: 12.5, color: "var(--faint)" }}>Total {usd(d.rawTotal)} · Counted {usd(d.counted)}</span>
              </div>
              <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 12px" }}>
                Each row is one person you invited directly, with their whole team under them. The amount is <b>their own package plus everything bought below them</b>, so a small account can sit on top of a big team.
              </p>
              <div style={{ display: "grid", gap: 12 }}>
                {d.legs.map((l, i) => {
                  const share = d.rawTotal > 0 ? (l.amount / d.rawTotal) * 100 : 0;
                  const partly = i === 0 && limited;
                  return (
                    <div key={i}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                        <span><b>{l.name}</b>{partly && <span style={{ color: "#f7a21b", marginLeft: 8, fontSize: 11.5 }}>only part counts</span>}</span>
                        <span className="tnum">{usd(l.amount)} <span style={{ color: "var(--faint)" }}>({share.toFixed(0)}%)</span></span>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
                        Their own package <b>{usd(l.own)}</b> + their team below <b>{usd(l.below)}</b>
                        {partly && <span style={{ color: "#f7a21b" }}> · only {usd(Math.max(0, d.counted - (d.rawTotal - l.amount)))} of this counts toward your reward</span>}
                      </div>
                      <div style={{ height: 8, borderRadius: 999, background: "rgba(255,255,255,.07)", overflow: "hidden" }}>
                        <div style={{ width: `${Math.max(2, share)}%`, height: "100%", borderRadius: 999, background: partly ? "linear-gradient(90deg,#f7a21b,#f5c542)" : "linear-gradient(90deg,#7c3aed,#db2777)" }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p style={{ fontSize: 12, color: "var(--faint)", margin: "10px 0 0" }}>One leg counts for at most {cfg.settings.maxLegPercent}% of your counted business. Grow every side.</p>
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
        <Card title="Recent income" hint="Every credit to your account, newest first, and where it came from.">
          <details style={{ marginBottom: 14, border: "1px solid var(--border)", borderRadius: 12, padding: "10px 14px", background: "rgba(255,255,255,.02)" }}>
            <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 700 }}>What do these incomes mean?</summary>
            <div style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.6, marginTop: 10, display: "grid", gap: 8 }}>
              <div><b style={{ color: "var(--text, #fff)" }}>Daily spin</b>: your own daily return on your package.</div>
              <div><b style={{ color: "var(--text, #fff)" }}>Team spin income</b> (also called level income or ROI to ROI): when someone in your team spins, you earn a small share of what they earned. &quot;Level 1&quot; is a person you invited yourself, &quot;level 2&quot; is someone they invited, and so on up to level 15. The closer the level, the bigger your share ({d.cfg.levelPercents.slice(0, 3).join("%, ")}% for levels 1 to 3, less further down).</div>
              <div><b style={{ color: "var(--text, #fff)" }}>Referral bonus</b>: {d.cfg.settings.directPercent}% of the package of each person you invite. It is paid on the Monday after they buy.</div>
              <div><b style={{ color: "var(--text, #fff)" }}>Team reward, Salary, Royalty, Pool, Bonanza</b>: rewards for growing your team business and company programmes.</div>
            </div>
          </details>
          {d.ledger.length === 0 ? <p style={{ color: "var(--faint)", fontSize: 13 }}>Nothing yet. Your first spin will show up here.</p> : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {d.ledger.map((r) => <IncomeRow key={r.id} r={r} levelPercents={d.cfg.levelPercents} directPercent={d.cfg.settings.directPercent} />)}
            </div>
          )}
        </Card>
      )}

      {d.withdrawals.length > 0 && (
        <Card title="Your withdrawals" hint="When a withdrawal is paid, the transaction id of the transfer appears here so you can check it on the blockchain.">
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
              <thead><tr style={{ textAlign: "left", color: "var(--faint)" }}><th style={{ padding: "4px 8px 8px 0" }}>Requested</th><th>Amount</th><th>You receive</th><th>Status</th><th>Transaction id</th></tr></thead>
              <tbody>
                {d.withdrawals.map((w) => {
                  const label = { pending: "Waiting for approval", approved: "Approved, payment on the way", paid: "Paid", rejected: "Rejected, amount returned" }[w.status as string] ?? w.status;
                  const color = w.status === "paid" ? "#22c55e" : w.status === "rejected" ? "#f87171" : "#f59e0b";
                  return (
                    <tr key={w.id} style={{ borderTop: "1px solid var(--border)" }}>
                      <td style={{ padding: "9px 8px 9px 0" }}>{w.createdAt.toLocaleDateString("en-GB")}</td>
                      <td className="tnum">{usd(Number(w.amount))}</td>
                      <td className="tnum">{usd(Number(w.netAmount))}</td>
                      <td><span style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 9px", borderRadius: 999, color, border: `1px solid ${color}55`, whiteSpace: "nowrap" }}>{label}</span></td>
                      <td style={{ wordBreak: "break-all", fontSize: 12 }}>{w.paidTxId ? <code style={{ userSelect: "all" }}>{w.paidTxId}</code> : <span style={{ color: "var(--faint)" }}>{w.status === "rejected" ? "–" : "Shown once paid"}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
