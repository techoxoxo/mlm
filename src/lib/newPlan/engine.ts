import { randomInt } from "node:crypto";
import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DB } from "@/db";
import { withTxRetry } from "../distribution";
import {
  DEFAULT_LEVEL_PERCENTS,
  DEFAULT_REWARD_TIERS,
  DEFAULT_SETTINGS,
  capLimit,
  creditWithCap,
  dateKey,
  isEarningDay,
  isSpinOpen,
  nextSpinInstant,
  spinPhase,
  SPIN_CLOSE_HOUR,
  SPIN_OPEN_HOUR,
  payoutDateKey,
  rollSpin,
  spinAmount,
  type PlanSettings,
  type RewardTier,
} from "./rules";

const { users, npSettings, npLevelTiers, npRewardTiers, npMembers, npPackages, npLedger, npSpins, cryptoTransactions } = schema;

import { evaluateRewardsTx } from "./rewards";
import { addLegBusiness, qualifyLevel15 } from "./team";
import { loadConfig, creditIncome, secureRandom, type PlanConfig, type Tx } from "./core";
export { loadConfig, creditIncome, secureRandom };
export type { PlanConfig, CreditResult } from "./core";

/* ------------------------------------------------------------------ activation */

export type ActivateResult = { packageId: string; sponsorId: string | null; directCredited: number; directPayoutOn: string | null };

/**
 * Open or top up a member's package. The sponsor becomes a *working* member
 * (permanently, raising their cap to 5x) and earns 5% direct income, which is
 * held until the next closing and paid on Monday.
 * Called after a confirmed payment, inside that payment's transaction.
 */
/**
 * Every package must say how it was activated. A gateway payment must carry the id of its
 * completed crypto_transactions row (the transaction id and payment info are stored with the package);
 * a bypass is either an admin (who is recorded) or the system.
 */
export type Activation =
  | { kind: "gateway"; cryptoTxId: string }
  | { kind: "admin"; adminId: string; note?: string }
  | { kind: "system"; note?: string }
  | { kind: "green_wallet" };

export async function activatePackageTx(tx: Tx, userId: string, amount: number, now = new Date(), opts: { fresh?: boolean; origin: Activation }): Promise<ActivateResult> {
  // fresh=false: money recycled from the member's own Green Wallet. It raises their package and
  // limit, but is not new business, so it pays no direct income and counts for no one's team.
  const fresh = opts.fresh ?? true;
  const cfg = await loadConfig(tx);
  if (!cfg.enabled) throw new Error("The new income plan is not open yet");
  if (!Number.isInteger(amount) || amount <= 0) throw new Error("Package amount must be a positive whole number");

  const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
  if (!user) throw new Error("User not found");
  if (user.frozen) throw new Error("This account is frozen");

  await tx.insert(npMembers).values({ userId }).onConflictDoNothing();
  const [before] = await tx.select().from(npMembers).where(eq(npMembers.userId, userId)).for("update");
  await tx
    .update(npMembers)
    .set({
      packageAmount: sql`${npMembers.packageAmount} + ${amount}`,
      activatedAt: sql`coalesce(${npMembers.activatedAt}, ${now.toISOString()}::timestamptz)`,
      // a first package of $1,000 or more qualifies for the pool
      ...(before.packageAmount === 0 && amount >= 1000 ? { poolEligible: true } : {}),
    })
    .where(eq(npMembers.userId, userId));
  const origin = opts.origin;
  if (!origin) throw new Error("Say how this package was activated (gateway payment or bypass)");
  let provenance: Partial<typeof npPackages.$inferInsert> = { source: origin.kind };
  if (origin.kind === "gateway") {
    const [ct] = await tx.select().from(cryptoTransactions).where(eq(cryptoTransactions.id, origin.cryptoTxId));
    if (!ct || !ct.paymentId) throw new Error("A gateway activation needs the payment transaction (id and payment id are mandatory)");
    if (ct.userId !== userId) throw new Error("That payment belongs to a different account");
    provenance = {
      source: "gateway",
      cryptoTxId: ct.id,
      gatewayPaymentId: ct.paymentId,
      gatewayInfo: { gateway: ct.gateway, paymentId: ct.paymentId, txHash: ct.txHash, network: ct.network, amountUsdt: ct.amountUsdt, status: ct.status, paidAt: now.toISOString() },
    };
  } else if (origin.kind === "admin") {
    provenance = { source: "admin", activatedBy: origin.adminId, note: origin.note ?? null };
  } else if (origin.kind === "system") {
    provenance = { source: "system", note: origin.note ?? null };
  }
  const [pkg] = await tx.insert(npPackages).values({ userId, amount, ...provenance }).returning({ id: npPackages.id });

  let directCredited = 0;
  let directPayoutOn: string | null = null;
  if (fresh && user.sponsorId) {
    const [sm] = await tx.select().from(npMembers).where(eq(npMembers.userId, user.sponsorId)).for("update");
    if (sm && sm.packageAmount > 0) {
      if (!sm.isWorking) {
        await tx.update(npMembers).set({ isWorking: true, workingAt: now }).where(eq(npMembers.userId, user.sponsorId));
      }
      directPayoutOn = payoutDateKey(now, cfg.settings.timezone);
      const r = await creditIncome(tx, cfg, user.sponsorId, "direct_income", (amount * cfg.settings.directPercent) / 100, {
        key: `np_direct:${pkg.id}`,
        counterpartyId: userId,
        note: `Direct income (${cfg.settings.directPercent}% of ${amount})`,
        releaseOn: directPayoutOn,
      });
      directCredited = r.credited;
    }
  }
  // New business counts for every active upline under the leg it came through;
  // each may now have reached a reward step.
  if (fresh) {
    for (const upline of await addLegBusiness(tx, userId, amount)) {
      await evaluateRewardsTx(tx, cfg, upline);
    }
    // a brand-new member is someone's 15th level: that member may now qualify for the pool
    if (before.packageAmount === 0) await qualifyLevel15(tx, userId, now);
  }
  return { packageId: pkg.id, sponsorId: user.sponsorId ?? null, directCredited, directPayoutOn };
}

/** Convenience for scripts and tests: a bypass activation by the system (no payment). */
export const activatePackage = (userId: string, amount: number, now = new Date(), origin: Activation = { kind: "system", note: "script/test" }) =>
  withTxRetry(() => db.transaction((tx) => activatePackageTx(tx, userId, amount, now, { origin })));

/* ------------------------------------------------------------------ spin */

export type SpinResult = {
  alreadyClaimed: boolean;
  percent: number;
  bonus: boolean;
  credited: number;
  cut: number;
  levelPaid: number;
};

/**
 * The daily spin. Monday to Friday only, once per local day. The server draws
 * the rate, credits the member (through the cap), then pays ROI to ROI up the
 * sponsor chain on the amount actually credited.
 */
export async function claimSpin(userId: string, now = new Date(), rand: () => number = secureRandom): Promise<SpinResult> {
  return withTxRetry(() =>
    db.transaction(async (tx) => {
      const cfg = await loadConfig(tx);
      if (!cfg.enabled) throw new Error("The new income plan is not open yet");
      const tz = cfg.settings.timezone;
      if (!isEarningDay(now, tz)) throw new Error("No spin on Saturday and Sunday");
      if (!isSpinOpen(now, tz)) throw new Error(`Spins are open from ${SPIN_OPEN_HOUR}:00 AM to ${SPIN_CLOSE_HOUR - 12}:00 PM (${tz}) on weekdays`);

      const [u] = await tx.select().from(users).where(eq(users.id, userId));
      if (!u || u.frozen) throw new Error("This account cannot spin");
      const [m] = await tx.select().from(npMembers).where(eq(npMembers.userId, userId)).for("update");
      if (!m || m.packageAmount <= 0) throw new Error("Activate a package to start spinning");

      const claimDate = dateKey(now, tz);
      const { percent, bonus } = rollSpin(rand, cfg.settings);
      const [spin] = await tx
        .insert(npSpins)
        .values({ userId, claimDate, packageAmount: m.packageAmount, percent: percent.toFixed(3), bonus })
        .onConflictDoNothing()
        .returning({ id: npSpins.id });

      if (!spin) {
        const [old] = await tx
          .select()
          .from(npSpins)
          .where(and(eq(npSpins.userId, userId), eq(npSpins.claimDate, claimDate)));
        return { alreadyClaimed: true, percent: Number(old.percent), bonus: old.bonus, credited: Number(old.credited), cut: 0, levelPaid: 0 };
      }

      const own = await creditIncome(tx, cfg, userId, "spin_roi", spinAmount(m.packageAmount, percent), {
        key: `np_spin:${spin.id}`,
        note: `Daily spin ${percent}%`,
      });
      await tx.update(npSpins).set({ credited: own.credited.toFixed(6) }).where(eq(npSpins.id, spin.id));

      // ROI to ROI: always walk upward, so two concurrent spins never lock in opposite order.
      let levelPaid = 0;
      let current = u.sponsorId;
      for (let level = 1; current && level <= cfg.levelPercents.length && own.credited > 0; level++) {
        const r = await creditIncome(tx, cfg, current, "level_income", (own.credited * cfg.levelPercents[level - 1]) / 100, {
          key: `np_level:${spin.id}:${level}`,
          counterpartyId: userId,
          level,
          note: `ROI to ROI level ${level}`,
        });
        levelPaid += r.credited;
        const [up] = await tx.select({ sponsorId: users.sponsorId }).from(users).where(eq(users.id, current));
        current = up?.sponsorId ?? null;
      }
      return { alreadyClaimed: false, percent, bonus, credited: own.credited, cut: own.cut, levelPaid };
    }),
  );
}

/* ------------------------------------------------------------------ Monday release */

/**
 * Moves everything whose payout date has arrived (direct income, later salary
 * and royalty) into the withdrawable income balance. Safe to run repeatedly:
 * each ledger row is released exactly once.
 */
export async function releaseDueIncome(now = new Date()): Promise<{ rows: number; members: number; total: number }> {
  return withTxRetry(() =>
    db.transaction(async (tx) => {
      const cfg = await loadConfig(tx);
      const today = dateKey(now, cfg.settings.timezone);
      const released = await tx
        .update(npLedger)
        .set({ releasedAt: now })
        .where(and(isNull(npLedger.releasedAt), lte(npLedger.releaseOn, today)))
        .returning({ userId: npLedger.userId, amount: npLedger.amount });
      const perUser = new Map<string, number>();
      for (const r of released) perUser.set(r.userId, (perUser.get(r.userId) ?? 0) + Number(r.amount));
      let total = 0;
      for (const [userId, sum] of [...perUser].sort(([a], [b]) => (a < b ? -1 : 1))) {
        total += sum;
        await tx
          .update(npMembers)
          .set({ incomeBalance: sql`${npMembers.incomeBalance} + ${sum.toFixed(6)}` })
          .where(eq(npMembers.userId, userId));
      }
      return { rows: released.length, members: perUser.size, total };
    }),
  );
}

/* ------------------------------------------------------------------ read model */

export async function getMemberOverview(userId: string, now = new Date()) {
  const cfg = await loadConfig();
  const [m] = await db.select().from(npMembers).where(eq(npMembers.userId, userId));
  if (!m) return null;
  const cap = capLimit(m.packageAmount, m.isWorking, cfg.settings);
  const earned = Number(m.earned);
  const [pending] = await db
    .select({ total: sql<string>`coalesce(sum(${npLedger.amount}), 0)` })
    .from(npLedger)
    .where(and(eq(npLedger.userId, userId), isNull(npLedger.releasedAt)));
  const [today] = await db
    .select({ id: npSpins.id })
    .from(npSpins)
    .where(and(eq(npSpins.userId, userId), eq(npSpins.claimDate, dateKey(now, cfg.settings.timezone))));
  return {
    packageAmount: m.packageAmount,
    isWorking: m.isWorking,
    cap,
    earned,
    headroom: Math.max(0, cap - earned),
    incomeBalance: Number(m.incomeBalance),
    greenBalance: Number(m.greenBalance),
    pendingPayout: Number(pending?.total ?? 0),
    rewardStep: m.rewardStep,
    spunToday: !!today,
    canSpinToday: isSpinOpen(now, cfg.settings.timezone) && !today && m.packageAmount > 0,
    spinPhase: spinPhase(now, cfg.settings.timezone),
    nextSpinAt: !(isSpinOpen(now, cfg.settings.timezone) && !today) && m.packageAmount > 0 ? nextSpinInstant(now, cfg.settings.timezone, !!today).toISOString() : null,
    timezone: cfg.settings.timezone,
  };
}
