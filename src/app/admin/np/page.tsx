import { eq, gt, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadConfig } from "@/lib/newPlan/core";
import { dateKey } from "@/lib/newPlan/rules";
import { MasterButton } from "@/components/MasterConfirm";
import { setNpEnabledAction, runNpJobAction } from "@/app/actions/adminNp";
import Link from "next/link";
import { Advanced, Badge, Card, Stat, Table, Todo, grid, money, stack } from "./ui";

export const dynamic = "force-dynamic";
const { npMembers, npLedger, npWithdrawals, npPool, npSpins, npPackages } = schema;

const INCOME = new Set(["spin_roi", "level_income", "direct_income", "salary", "royalty", "reward", "pool", "bonanza"]);
const NAME: Record<string, string> = { spin_roi: "My spin (ROI)", level_income: "ROI of ROI", direct_income: "Direct income", salary: "Salary", royalty: "Royalty", reward: "Reward", pool: "Pool share", bonanza: "Bonanza" };

export default async function NpOverview() {
  const cfg = await loadConfig();
  const today = dateKey(new Date(), cfg.settings.timezone);
  const [m] = await db.select({
    members: sql<number>`count(*)::int`,
    packages: sql<string>`coalesce(sum(${npMembers.packageAmount}),0)`,
    earned: sql<string>`coalesce(sum(${npMembers.earned}),0)`,
    income: sql<string>`coalesce(sum(${npMembers.incomeBalance}),0)`,
    green: sql<string>`coalesce(sum(${npMembers.greenBalance}),0)`,
    working: sql<number>`count(*) filter (where ${npMembers.isWorking})::int`,
  }).from(npMembers).where(gt(npMembers.packageAmount, 0));
  const [pending] = await db.select({ total: sql<string>`coalesce(sum(${npLedger.amount}),0)` }).from(npLedger).where(isNull(npLedger.releasedAt));
  const [wd] = await db.select({ n: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${npWithdrawals.amount}),0)` }).from(npWithdrawals).where(eq(npWithdrawals.status, "pending"));
  const [pool] = await db.select().from(npPool).where(eq(npPool.id, 1));
  const [spins] = await db.select({ n: sql<number>`count(*)::int` }).from(npSpins).where(eq(npSpins.claimDate, today));
  const byType = await db.select({
    type: npLedger.type, total: sql<string>`sum(${npLedger.amount})`, cut: sql<string>`sum(${npLedger.cut})`, n: sql<number>`count(*)::int`,
    paid: sql<string>`coalesce(sum(case when ${npLedger.releasedAt} is not null then ${npLedger.amount} else 0 end),0)`,
    held: sql<string>`coalesce(sum(case when ${npLedger.releasedAt} is null then ${npLedger.amount} else 0 end),0)`,
  }).from(npLedger).groupBy(npLedger.type).orderBy(sql`sum(${npLedger.amount}) desc`);

  // ---- funds: money received, money paid out, what is still owed
  const pk = await db.select({ source: npPackages.source, total: sql<string>`coalesce(sum(${npPackages.amount}),0)`, n: sql<number>`count(*)::int` }).from(npPackages).groupBy(npPackages.source);
  const pkg = (src: string) => Number(pk.find((r) => r.source === src)?.total ?? 0);
  const wds = await db.select({
    status: npWithdrawals.status, n: sql<number>`count(*)::int`, gross: sql<string>`coalesce(sum(${npWithdrawals.amount}),0)`, net: sql<string>`coalesce(sum(${npWithdrawals.netAmount}),0)`,
  }).from(npWithdrawals).groupBy(npWithdrawals.status);
  const wdOf = (st: string) => wds.find((r) => r.status === st);
  const viaGateway = pkg("gateway");
  const outside = pkg("admin") + pkg("system"); // started by an admin/system: the company was paid outside the gateway
  const received = viaGateway + outside;
  const paidOut = Number(wdOf("paid")?.net ?? 0);
  const onHand = received - paidOut;
  const netPct = 100 - cfg.settings.greenWalletPercent - cfg.settings.poolPercent;
  const queued = Number(wdOf("approved")?.net ?? 0) + Number(wdOf("pending")?.net ?? 0);
  const owedGross = Number(m.income) + Number(pending?.total ?? 0);
  const cashNeeded = (owedGross * netPct) / 100 + queued;
  const surplus = onHand - cashNeeded;
  const creditedTotal = byType.filter((t) => INCOME.has(t.type)).reduce((a, t) => a + Number(t.total), 0);

  const heldCount = Number((await db.select({ n: sql<number>`count(*)::int` }).from(npLedger).where(isNull(npLedger.releasedAt)))[0].n);
  const [approved] = await db.select({ n: sql<number>`count(*)::int` }).from(npWithdrawals).where(eq(npWithdrawals.status, "approved"));
  const toPay = approved.n;

  return (
    <div style={stack}>
      <Card
        title="New income plan"
        hint={cfg.enabled ? "The plan is live: members can sign up, buy packages, spin and withdraw." : "The plan is OFF. Nobody can buy a package, spin or withdraw until you turn it on."}
        right={
          <span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}>
            <Badge tone={cfg.enabled ? "good" : "warn"}>{cfg.enabled ? "Live" : "Off"}</Badge>
            <MasterButton label={cfg.enabled ? "Turn off" : "Turn on"} danger={cfg.enabled} action={setNpEnabledAction.bind(null, !cfg.enabled)} />
          </span>
        }
      >
        <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>
          New here? Read the <Link href="/admin/manual" style={{ color: "var(--gold)", fontWeight: 700 }}>user manual</Link>. It takes five minutes and explains every page.
        </p>
      </Card>

      <Card title="Needs your attention" hint="Check this once a day. When everything is ticked, there is nothing to do.">
        <div style={{ display: "grid", gap: 10 }}>
          <Todo count={wd.n} label={`withdrawal request${wd.n === 1 ? "" : "s"} waiting for approval (${money(wd.total)})`} href="/admin/np/withdrawals" cta="Review" done="No withdrawals waiting for approval" />
          <Todo count={toPay} label={`approved withdrawal${toPay === 1 ? "" : "s"} waiting to be paid`} href="/admin/np/withdrawals" cta="Pay now" done="Nothing left to pay" />
          <Todo count={!cfg.enabled ? 1 : 0} label="The plan is switched off" href="#top" cta="Turn on above" done="The plan is live" />
        </div>
      </Card>

      <Card title="Funds" hint="Money received (through the payment gateway, plus packages an admin started after being paid outside the gateway), what has been paid out, and whether what is still owed to members is covered. Green Wallet top-ups are members' own recycled money, so they are not counted as new money.">
        <div style={grid}>
          <Stat label="Money received" value={money(received)} hint={`Gateway ${money(viaGateway)} + outside the gateway ${money(outside)}`} tone="good" />
          <Stat label="Paid out to members" value={money(paidOut)} hint={`${wdOf("paid")?.n ?? 0} withdrawals paid (the ${netPct}% sent)`} />
          <Stat label="Funds on hand" value={money(onHand)} hint="Received minus paid out" tone="gold" />
          <Stat label="Still owed to members" value={money(cashNeeded)} hint={`Cash to send if everyone withdrew all they have earned so far (${netPct}% of ${money(owedGross)}, plus ${money(queued)} already requested)`} tone="warn" />
          <Stat label={surplus >= 0 ? "Surplus after owed" : "Shortfall"} value={money(Math.abs(surplus))} hint={surplus >= 0 ? "Funds on hand cover everything owed so far" : "Funds on hand do not cover everything owed so far"} tone={surplus >= 0 ? "good" : "warn"} />
          <Stat label="Pool reserve" value={money(pool?.balance)} hint="10% of approved withdrawals, shared with qualified members" />
        </div>
        <div style={{ marginTop: 16 }}>
          <Table
            head={["Where packages came from", "Packages", "Amount"]}
            rows={[
              ["Gateway payment", pk.find((r) => r.source === "gateway")?.n ?? 0, money(pkg("gateway"))],
              ["Started by admin (paid outside the gateway)", pk.find((r) => r.source === "admin")?.n ?? 0, money(pkg("admin"))],
              ["Started by the system (paid outside the gateway)", pk.find((r) => r.source === "system")?.n ?? 0, money(pkg("system"))],
              ["Green Wallet top-up (members' own recycled money)", pk.find((r) => r.source === "green_wallet")?.n ?? 0, money(pkg("green_wallet"))],
            ]}
          />
        </div>
        <div style={{ marginTop: 16 }}>
          <Table
            head={["Withdrawals", "Count", "Requested", "To send (net)"]}
            rows={(["pending", "approved", "paid", "rejected"] as const).map((st) => [
              { pending: "Waiting for approval", approved: "Approved, not paid yet", paid: "Paid", rejected: "Rejected (returned)" }[st],
              wdOf(st)?.n ?? 0, money(wdOf(st)?.gross), money(wdOf(st)?.net),
            ])}
          />
        </div>
      </Card>

      <Card title="How income was distributed" hint={`Total credited to members so far: ${money(creditedTotal)}. “In balance” is already released to members, “Held” is waiting for the Monday payout. Nothing leaves the company until a member withdraws.`}>
        <Table
          head={["Income", "Entries", "Credited", "Share", "In balance", "Held", "Cut by cap"]}
          rows={byType.filter((t) => INCOME.has(t.type)).map((t) => [
            NAME[t.type] ?? t.type, t.n, <b key="c">{money(t.total)}</b>,
            `${creditedTotal > 0 ? ((Number(t.total) / creditedTotal) * 100).toFixed(1) : "0.0"}%`,
            money(t.paid), money(t.held), money(t.cut),
          ])}
          empty="No income yet"
        />
      </Card>

      <div style={grid}>
        <Stat label="Active members" value={m.members} hint={`${m.working} are working members`} />
        <Stat label="Packages bought" value={money(m.packages, 0)} />
        <Stat label="Members can withdraw" value={money(m.income)} hint="Total withdrawable balances" />
        <Stat label="Held until payout" value={money(pending?.total)} hint={`${heldCount} entries, released after the Saturday closing`} tone="warn" />
        <Stat label="Spins today" value={spins.n} hint={today} />
      </div>

      <Advanced title="Income by type">
        <p style={{ color: "var(--muted)", fontSize: 13, margin: "0 0 12px" }}>Money credited to members so far. “Cut by cap” is what the 2× / 5× limit removed.</p>
        <Table head={["Type", "Entries", "Credited", "Cut by cap"]} rows={byType.map((t) => [t.type.replace(/_/g, " "), t.n, money(t.total), money(t.cut)])} empty="No income yet" />
        <div style={{ ...grid, marginTop: 14 }}>
          <Stat label="Total earned (counts to cap)" value={money(m.earned)} />
          <Stat label="Green Wallets" value={money(m.green)} />
        </div>
      </Advanced>

      <Advanced title="Run a job by hand (only if something looks stuck)">
        <p style={{ color: "var(--muted)", fontSize: 13, margin: "0 0 12px" }}>These already run by themselves on a schedule. You only need them to catch up, for example after the server was down. Pressing one twice is safe.</p>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          <MasterButton label="Release due payouts" action={runNpJobAction.bind(null, "release")} />
          <MasterButton label="Add today's salary" action={runNpJobAction.bind(null, "salary")} />
          <MasterButton label="Pay last week's royalty" action={runNpJobAction.bind(null, "royalty")} />
        </div>
      </Advanced>

      <p style={{ margin: 0, fontSize: 12.5, color: "var(--faint)" }}>
        Also available: <Link href="/admin/all" style={{ color: "var(--gold)" }}>money in and out across all plans</Link>.
      </p>
    </div>
  );
}
