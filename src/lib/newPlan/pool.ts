import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { withTxRetry } from "../distribution";
import { creditIncome, loadConfig } from "./core";
import { dateKey } from "./rules";
import { sql } from "drizzle-orm";

const { users, npMembers, npPool } = schema;

/**
 * Shares the pool equally among qualified members (Reward 1, a first package of
 * $1,000 or more, or an admin-set qualification). Each share passes through the
 * member's cap; whatever the cap removes stays in the pool. Idempotent per day.
 */
export async function distributePool(now = new Date()) {
  const cfg = await loadConfig();
  if (!cfg.enabled) return { members: 0, share: 0, distributed: 0 };
  const day = dateKey(now, cfg.settings.timezone);
  return withTxRetry(() =>
    db.transaction(async (tx) => {
      await tx.insert(npPool).values({ id: 1 }).onConflictDoNothing();
      const [pool] = await tx.select().from(npPool).where(eq(npPool.id, 1)).for("update");
      const eligible = await tx
        .select({ userId: npMembers.userId })
        .from(npMembers)
        .innerJoin(users, eq(users.id, npMembers.userId))
        .where(and(eq(npMembers.poolEligible, true), gt(npMembers.packageAmount, 0), eq(users.frozen, false)))
        .orderBy(npMembers.userId);
      const share = eligible.length ? Math.floor((Number(pool.balance) / eligible.length) * 100) / 100 : 0;
      if (share <= 0) return { members: eligible.length, share: 0, distributed: 0 };
      let distributed = 0;
      for (const m of eligible) {
        const r = await creditIncome(tx, cfg, m.userId, "pool", share, { key: `np_pool:${day}:${m.userId}`, note: `Pool share ${day}` });
        distributed += r.credited;
      }
      await tx.update(npPool).set({ balance: sql`${npPool.balance} - ${distributed.toFixed(6)}` }).where(eq(npPool.id, 1));
      return { members: eligible.length, share, distributed };
    }),
  );
}

/** Admin: add or remove a member from the pool (an override; the "open Level 15 within a month" rule is applied automatically). */
export const setPoolEligible = (userId: string, eligible: boolean) =>
  db.update(npMembers).set({ poolEligible: eligible }).where(eq(npMembers.userId, userId));

/** Bonanza: a special campaign credit. It is outside the 2x / 5x cap. */
export const creditBonanza = (userId: string, amount: number, campaign: string, key: string) =>
  withTxRetry(() =>
    db.transaction(async (tx) => creditIncome(tx, await loadConfig(tx), userId, "bonanza", amount, { key: `np_bonanza:${key}:${userId}`, note: `Bonanza: ${campaign}` })),
  );
