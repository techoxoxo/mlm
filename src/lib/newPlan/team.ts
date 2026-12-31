import { and, eq, sql } from "drizzle-orm";
import { schema } from "@/db";
import type { Tx } from "./core";

const { users, npMembers, npTeamLegs } = schema;

/**
 * Records `amount` of new business on every active upline member, under the
 * leg (the upline's direct referral) it came through. Walks upward only, so
 * locks are always taken in one direction. Returns the uplines it touched,
 * nearest first, so their reward steps can be re-checked.
 *
 * Only members who already hold a package count business: what was bought
 * before they joined does not count for them.
 */
export async function addLegBusiness(tx: Tx, userId: string, amount: number): Promise<string[]> {
  const touched: string[] = [];
  let leg = userId;
  const [first] = await tx.select({ sponsorId: users.sponsorId }).from(users).where(eq(users.id, userId));
  let current = first?.sponsorId ?? null;
  while (current) {
    const [m] = await tx
      .select({ packageAmount: npMembers.packageAmount })
      .from(npMembers)
      .where(eq(npMembers.userId, current))
      .for("update");
    if (m && m.packageAmount > 0) {
      await tx
        .insert(npTeamLegs)
        .values({ userId: current, legId: leg, amount: amount.toFixed(2) })
        .onConflictDoUpdate({
          target: [npTeamLegs.userId, npTeamLegs.legId],
          set: { amount: sql`${npTeamLegs.amount} + ${amount.toFixed(2)}` },
        });
      touched.push(current);
    }
    leg = current;
    const [up] = await tx.select({ sponsorId: users.sponsorId }).from(users).where(eq(users.id, current));
    current = up?.sponsorId ?? null;
  }
  return touched;
}

/** Business per leg for one member. */
export async function loadLegs(tx: Tx, userId: string): Promise<number[]> {
  const rows = await tx.select({ amount: npTeamLegs.amount }).from(npTeamLegs).where(and(eq(npTeamLegs.userId, userId)));
  return rows.map((r) => Number(r.amount));
}

/**
 * Pool rule: "open Level 15 within a month of activating your ID". When a new member opens their
 * first package, the member exactly 15 levels above them has just got a team 15 levels deep; if their
 * own ID was activated no more than 30 days ago they qualify for the pool. Returns who qualified.
 */
export async function qualifyLevel15(tx: Tx, newMemberId: string, now: Date): Promise<string | null> {
  let current = newMemberId;
  for (let i = 0; i < 15; i++) {
    const [u] = await tx.select({ sponsorId: users.sponsorId }).from(users).where(eq(users.id, current));
    if (!u?.sponsorId) return null;
    current = u.sponsorId;
  }
  const [m] = await tx.select({ packageAmount: npMembers.packageAmount, activatedAt: npMembers.activatedAt, poolEligible: npMembers.poolEligible }).from(npMembers).where(eq(npMembers.userId, current));
  if (!m || m.packageAmount <= 0 || !m.activatedAt || m.poolEligible) return null;
  if (now.getTime() - m.activatedAt.getTime() > 30 * 24 * 3600 * 1000) return null;
  await tx.update(npMembers).set({ poolEligible: true }).where(eq(npMembers.userId, current));
  return current;
}
