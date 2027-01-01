import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadConfig } from "./core";
import { getMemberOverview } from "./engine";
import { countedTeamBusiness } from "./rules";

const { users, npMembers, npTeamLegs, npLedger, npWithdrawals } = schema;

/** Everything the member's new-plan page needs, in one read. */
export async function getNpDashboard(userId: string, now = new Date()) {
  const cfg = await loadConfig();
  const overview = await getMemberOverview(userId, now);
  const [me] = await db.select({ name: users.name, referralCode: users.referralCode }).from(users).where(eq(users.id, userId));

  const legRows = await db
    .select({ name: users.name, amount: npTeamLegs.amount, own: npMembers.packageAmount })
    .from(npTeamLegs)
    .innerJoin(users, eq(users.id, npTeamLegs.legId))
    .leftJoin(npMembers, eq(npMembers.userId, npTeamLegs.legId))
    .where(eq(npTeamLegs.userId, userId));
  const legs = legRows
    .map((l) => {
      const amount = Number(l.amount);
      const own = Math.min(amount, Number(l.own ?? 0));
      return { name: l.name, amount, own, below: amount - own };
    })
    .sort((a, b) => b.amount - a.amount);
  const counted = countedTeamBusiness(legs.map((l) => l.amount), cfg.settings);
  const rawTotal = legs.reduce((a, l) => a + l.amount, 0);

  const [{ directs }] = await db.select({ directs: sql<number>`count(*)::int` }).from(users).where(eq(users.sponsorId, userId));
  const ledgerRows = await db
    .select({ r: npLedger, cpName: users.name, cpSerial: npMembers.memberNo })
    .from(npLedger)
    .leftJoin(users, eq(users.id, npLedger.counterpartyId))
    .leftJoin(npMembers, eq(npMembers.userId, npLedger.counterpartyId))
    .where(eq(npLedger.userId, userId))
    .orderBy(desc(npLedger.createdAt))
    .limit(30);
  const ledger = ledgerRows.map((x) => ({ ...x.r, cpName: x.cpName ?? null, cpSerial: x.cpSerial ?? null }));
  const withdrawals = await db.select().from(npWithdrawals).where(eq(npWithdrawals.userId, userId)).orderBy(desc(npWithdrawals.createdAt)).limit(10);

  const step = overview?.rewardStep ?? 0;
  const next = cfg.rewardTiers.find((t) => t.step === step + 1) ?? null;
  return { cfg, overview, me, legs, counted, rawTotal, directs, ledger, withdrawals, step, next };
}
