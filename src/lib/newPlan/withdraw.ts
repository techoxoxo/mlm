import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { withTxRetry } from "../distribution";
import { activatePackageTx } from "./engine";
import { loadConfig, type Tx } from "./core";
import { payoutDateKey, validateWithdrawal, withdrawalSplit } from "./rules";

const { users, npMembers, npLedger, npWithdrawals, npPool } = schema;

/**
 * Withdrawal lifecycle: request -> approve (Monday queue) -> paid, or reject.
 *
 * The full amount is taken out of the income balance when requested, so it
 * cannot be spent twice. Approval moves the 20% deduction: 10% to the member's
 * Green Wallet (locked, upgrade/top-up only) and 10% to the pool reserve. The
 * member is paid the remaining 80%. A rejection returns the full amount.
 */
export async function requestWithdrawal(userId: string, amount: number, destination: string, now = new Date()) {
  return withTxRetry(() =>
    db.transaction(async (tx) => {
      const cfg = await loadConfig(tx);
      if (!cfg.enabled) throw new Error("The new income plan is not open yet");
      const bad = validateWithdrawal(amount, cfg.settings);
      if (bad) throw new Error(bad);
      if (!destination.trim()) throw new Error("A payout destination is required");

      const [u] = await tx.select({ frozen: users.frozen }).from(users).where(eq(users.id, userId));
      if (!u || u.frozen) throw new Error("This account cannot withdraw");
      const [m] = await tx.select().from(npMembers).where(eq(npMembers.userId, userId)).for("update");
      if (!m || Number(m.incomeBalance) < amount) throw new Error("Not enough withdrawable balance");

      const split = withdrawalSplit(amount, cfg.settings);
      const [w] = await tx
        .insert(npWithdrawals)
        .values({
          userId,
          amount: amount.toFixed(6),
          greenAmount: split.green.toFixed(6),
          poolAmount: split.pool.toFixed(6),
          netAmount: split.net.toFixed(6),
          destination: destination.trim(),
          payoutOn: payoutDateKey(now, cfg.settings.timezone),
        })
        .returning();
      await tx.update(npMembers).set({ incomeBalance: sql`${npMembers.incomeBalance} - ${amount.toFixed(6)}` }).where(eq(npMembers.userId, userId));
      await tx.insert(npLedger).values({
        userId, type: "withdrawal", amount: (-amount).toFixed(6), note: "Withdrawal requested", releasedAt: new Date(), idempotencyKey: `np_wd:${w.id}`,
      });
      return w;
    }),
  );
}

async function lockWithdrawal(tx: Tx, id: string, from: ("pending" | "approved")[]) {
  const [w] = await tx.select().from(npWithdrawals).where(eq(npWithdrawals.id, id)).for("update");
  if (!w) throw new Error("Withdrawal not found");
  if (!from.includes(w.status as "pending" | "approved")) throw new Error(`Withdrawal is already ${w.status}`);
  return w;
}

export const approveWithdrawal = (id: string) =>
  withTxRetry(() =>
    db.transaction(async (tx) => {
      const w = await lockWithdrawal(tx, id, ["pending"]);
      await tx.update(npWithdrawals).set({ status: "approved", decidedAt: new Date() }).where(eq(npWithdrawals.id, id));
      await tx.update(npMembers).set({ greenBalance: sql`${npMembers.greenBalance} + ${w.greenAmount}` }).where(eq(npMembers.userId, w.userId));
      await tx.insert(npPool).values({ id: 1, balance: w.poolAmount }).onConflictDoUpdate({ target: npPool.id, set: { balance: sql`${npPool.balance} + ${w.poolAmount}` } });
      await tx.insert(npLedger).values([
        { userId: w.userId, type: "withdrawal_green", amount: w.greenAmount, note: "10% to Green Wallet", releasedAt: new Date(), idempotencyKey: `np_wd_green:${id}` },
        { userId: w.userId, type: "withdrawal_pool", amount: w.poolAmount, note: "10% to pool", releasedAt: new Date(), idempotencyKey: `np_wd_pool:${id}` },
      ]);
    }),
  );

export const markWithdrawalPaid = (id: string, txId: string) =>
  withTxRetry(() =>
    db.transaction(async (tx) => {
      const ref = (txId ?? "").trim();
      if (ref.length < 6 || ref.length > 200) throw new Error("Enter the transaction id of the payment you made (at least 6 characters)");
      const [dup] = await tx.select({ id: npWithdrawals.id }).from(npWithdrawals).where(eq(npWithdrawals.paidTxId, ref));
      if (dup) throw new Error("That transaction id is already recorded on another withdrawal");
      await lockWithdrawal(tx, id, ["approved"]);
      const now = new Date();
      await tx.update(npWithdrawals).set({ status: "paid", decidedAt: now, paidAt: now, paidTxId: ref }).where(eq(npWithdrawals.id, id));
    }),
  );

export const rejectWithdrawal = (id: string, note: string) =>
  withTxRetry(() =>
    db.transaction(async (tx) => {
      const w = await lockWithdrawal(tx, id, ["pending"]);
      await tx.update(npWithdrawals).set({ status: "rejected", note, decidedAt: new Date() }).where(eq(npWithdrawals.id, id));
      await tx.update(npMembers).set({ incomeBalance: sql`${npMembers.incomeBalance} + ${w.amount}` }).where(eq(npMembers.userId, w.userId));
      await tx.insert(npLedger).values({ userId: w.userId, type: "adjustment", amount: w.amount, note: `Withdrawal rejected: ${note}`, releasedAt: new Date(), idempotencyKey: `np_wd_refund:${id}` });
    }),
  );

/**
 * Spends the Green Wallet on a package top-up (the only thing it can be used
 * for). It is the member's own recycled money, so it raises their package and
 * limit but pays no direct income and counts for no one's team business.
 */
export const upgradeWithGreenWallet = (userId: string, amount: number, now = new Date()) =>
  withTxRetry(() =>
    db.transaction(async (tx) => {
      if (!Number.isInteger(amount) || amount <= 0) throw new Error("Enter a whole amount above zero");
      // Same lock order as a package payment (user row, then member row), so the two can never deadlock.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
      const [m] = await tx.select().from(npMembers).where(and(eq(npMembers.userId, userId))).for("update");
      if (!m || Number(m.greenBalance) < amount) throw new Error("Not enough Green Wallet balance");
      await tx.update(npMembers).set({ greenBalance: sql`${npMembers.greenBalance} - ${amount}` }).where(eq(npMembers.userId, userId));
      return activatePackageTx(tx, userId, amount, now, { fresh: false, origin: { kind: "green_wallet" } });
    }),
  );
