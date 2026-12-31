import Link from "next/link";
import { eq, gt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadConfig } from "@/lib/newPlan/core";
import { Badge, Card, Stat, grid, money, stack } from "../np/ui";

export const dynamic = "force-dynamic";
const { users, cryptoTransactions, npMembers, npPool, npWithdrawals } = schema;

export default async function CommonDashboard() {
  const cfg = await loadConfig();
  const [u] = await db.select({
    total: sql<number>`count(*)::int`,
    active: sql<number>`count(*) filter (where ${users.status} = 'active')::int`,
    frozen: sql<number>`count(*) filter (where ${users.frozen})::int`,
    roiInvested: sql<string>`coalesce(sum(${users.roiInvested}),0)`,
    roiEarned: sql<string>`coalesce(sum(${users.roiEarned}),0)`,
    points: sql<string>`coalesce(sum(${users.pointsBalance}),0)`,
  }).from(users).where(eq(users.role, "user"));
  const money_ = await db.select({
    type: cryptoTransactions.type,
    status: cryptoTransactions.status,
    n: sql<number>`count(*)::int`,
    usdt: sql<string>`coalesce(sum(${cryptoTransactions.amountUsdt}),0)`,
  }).from(cryptoTransactions).groupBy(cryptoTransactions.type, cryptoTransactions.status);
  const sum = (type: "deposit" | "withdrawal", status: string) => Number(money_.find((r) => r.type === type && r.status === status)?.usdt ?? 0);
  const waiting = money_.filter((r) => r.type === "withdrawal" && ["pending", "pending_admin_approval", "processing"].includes(r.status)).reduce((a, r) => a + r.n, 0);

  const [np] = await db.select({
    members: sql<number>`count(*)::int`,
    packages: sql<string>`coalesce(sum(${npMembers.packageAmount}),0)`,
    earned: sql<string>`coalesce(sum(${npMembers.earned}),0)`,
    balance: sql<string>`coalesce(sum(${npMembers.incomeBalance}),0)`,
  }).from(npMembers).where(gt(npMembers.packageAmount, 0));
  const [paidOut] = await db.select({ t: sql<string>`coalesce(sum(${npWithdrawals.netAmount}),0)`, n: sql<number>`count(*) filter (where ${npWithdrawals.status} in ('pending','approved'))::int` }).from(npWithdrawals).where(sql`${npWithdrawals.status} in ('approved','paid','pending')`);
  const [pool] = await db.select().from(npPool).where(eq(npPool.id, 1));

  const deposits = sum("deposit", "completed");
  const withdrawals = sum("withdrawal", "completed");

  return (
    <div style={stack}>
      <Card title="Money in and out" hint="Real payments through the gateway, across every plan.">
        <div style={grid}>
          <Stat label="Deposits received" value={money(deposits)} tone="good" />
          <Stat label="Withdrawals paid (existing plans)" value={money(withdrawals)} />
          <Stat label="New-plan payouts owed or paid" value={money(paidOut?.t)} hint={`${paidOut?.n ?? 0} in the queue`} />
          <Stat label="Withdrawals waiting" value={waiting + (paidOut?.n ?? 0)} tone={waiting + (paidOut?.n ?? 0) ? "warn" : undefined} />
        </div>
      </Card>

      <Card title="Members" hint="Everyone on the platform.">
        <div style={grid}>
          <Stat label="Registered users" value={u.total} />
          <Stat label="Active on existing plans" value={u.active} />
          <Stat label="Active on new plan" value={np.members} />
          <Stat label="Frozen accounts" value={u.frozen} tone={u.frozen ? "warn" : undefined} />
        </div>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", gap: 22 }}>
        <Card title="Existing plans" right={<Link href="/admin"><Badge>open</Badge></Link>}>
          <div style={grid}>
            <Stat label="Points in wallets" value={Number(u.points).toLocaleString()} />
            <Stat label="ROI invested" value={money(u.roiInvested, 0)} />
            <Stat label="ROI earned" value={money(u.roiEarned)} />
          </div>
        </Card>
        <Card title="New income plan" right={<span style={{ display: "inline-flex", gap: 8 }}><Badge tone={cfg.enabled ? "good" : "warn"}>{cfg.enabled ? "Live" : "Off"}</Badge><Link href="/admin/np"><Badge>open</Badge></Link></span>}>
          <div style={grid}>
            <Stat label="Packages bought" value={money(np.packages, 0)} />
            <Stat label="Earned by members" value={money(np.earned)} />
            <Stat label="Withdrawable" value={money(np.balance)} />
            <Stat label="Pool reserve" value={money(pool?.balance)} />
          </div>
        </Card>
      </div>
    </div>
  );
}
