import { and, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { MasterButton, MasterForm } from "@/components/MasterConfirm";
import { creditNpBonanzaAction, distributeNpPoolAction } from "@/app/actions/adminNp";
import { Card, Stat, grid, money, stack } from "../ui";

export const dynamic = "force-dynamic";
const { npMembers, npPool, users } = schema;

export default async function NpPool() {
  const [pool] = await db.select().from(npPool).where(eq(npPool.id, 1));
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(npMembers)
    .innerJoin(users, eq(users.id, npMembers.userId))
    .where(and(eq(npMembers.poolEligible, true), gt(npMembers.packageAmount, 0), eq(users.frozen, false)));
  const balance = Number(pool?.balance ?? 0);
  const share = n ? Math.floor((balance / n) * 100) / 100 : 0;

  return (
    <div style={stack}>
      <div style={grid}>
        <Stat label="Pool reserve" value={money(balance)} hint="10% of every approved withdrawal" />
        <Stat label="Qualified members" value={n} />
        <Stat label="Share each, if shared now" value={money(share)} />
      </div>
      <Card
        title="Share the pool"
        hint="Splits the reserve equally among qualified members: Reward 1, a first package of $1,000 or more, or added by hand on the Members page. Any amount the 2×/5× cap removes stays in the pool. Runs automatically every Monday; once per day at most."
        right={<MasterButton label="Share pool now" action={distributeNpPoolAction} />}
      >
        <span />
      </Card>
      <Card title="Bonanza" hint="A special campaign credit. It is paid on top and does NOT count towards the member's cap.">
        <MasterForm action={creditNpBonanzaAction} submitLabel="Credit bonanza">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>
            <div><label className="label">Member email</label><input className="input" name="email" type="email" required style={{ width: "100%" }} /></div>
            <div><label className="label">Amount ($)</label><input className="input" name="amount" type="number" step="0.01" min="0.01" required style={{ width: "100%" }} /></div>
            <div><label className="label">Campaign name</label><input className="input" name="campaign" required style={{ width: "100%" }} /></div>
          </div>
        </MasterForm>
      </Card>
    </div>
  );
}
