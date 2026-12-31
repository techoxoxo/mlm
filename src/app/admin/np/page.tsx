import { eq, gt, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadConfig } from "@/lib/newPlan/core";
import { dateKey } from "@/lib/newPlan/rules";
import { MasterButton } from "@/components/MasterConfirm";
import { setNpEnabledAction, runNpJobAction } from "@/app/actions/adminNp";
import Link from "next/link";
import { Advanced, Badge, Card, Stat, Table, Todo, grid, money, stack } from "./ui";

export const dynamic = "force-dynamic";
const { npMembers, npLedger, npWithdrawals, npPool, npSpins } = schema;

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
  const byType = await db.select({ type: npLedger.type, total: sql<string>`sum(${npLedger.amount})`, cut: sql<string>`sum(${npLedger.cut})`, n: sql<number>`count(*)::int` })
    .from(npLedger).groupBy(npLedger.type).orderBy(sql`sum(${npLedger.amount}) desc`);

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

      <div style={grid}>
        <Stat label="Active members" value={m.members} hint={`${m.working} are working members`} />
        <Stat label="Packages bought" value={money(m.packages, 0)} />
        <Stat label="Members can withdraw" value={money(m.income)} hint="Total withdrawable balances" />
        <Stat label="Held until payout" value={money(pending?.total)} hint={`${heldCount} entries, released after the Saturday closing`} tone="warn" />
        <Stat label="Pool reserve" value={money(pool?.balance)} hint="Shared among qualified members" />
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
