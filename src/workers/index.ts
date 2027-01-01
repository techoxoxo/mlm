import "dotenv/config";
import { Worker } from "bullmq";
import { connection } from "@/lib/redis";
import {
  DISTRIBUTION_QUEUE,
  DistributionJob,
  PAYMENT_CREDIT_QUEUE,
  PAYMENT_PAYOUT_QUEUE,
  RECONCILIATION_QUEUE,
  ROI_QUEUE,
  NP_QUEUE,
  ensureNpSchedule,
  PaymentCreditJob,
  PaymentPayoutJob,
  ensureReconciliationSchedule,
  ensureRoiSchedule,
  RECONCILIATION_CRON,
  ROI_CRON,
} from "@/lib/queue";
import { activate, decideChoice, post } from "@/lib/distribution";
import { reconcileBalances } from "@/lib/reconciliation";
import { activatePackageTx, releaseDueIncome } from "@/lib/newPlan/engine";
import { accrueSalary, accrueRoyalty } from "@/lib/newPlan/rewards";
import { distributePool } from "@/lib/newPlan/pool";
import { runRoiDailyDistribution, investInRoiPlanTx, type InvestResult } from "@/lib/roiPlan";
import { db, schema } from "@/db";
import type { DB } from "@/db";
import { eq, sql } from "drizzle-orm";
import { decrypt, hashWallet } from "@/lib/crypto";
import { createPayout, getPaymentStatus } from "@/lib/razcrypto";
import { publishEvent } from "@/lib/events";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

/**
 * Refunds a failed/rejected withdrawal to whichever wallet it was originally
 * debited from — pointsBalance for a normal withdrawal, or the ROI plan's
 * own isolated roiWithdrawableBalance for one sourced from there. Keeping
 * these two wallets fully separate cuts both ways: a failure must land the
 * money back where it came from, not always default to pointsBalance.
 */
async function refundFailedWithdrawal(
  tx: Tx,
  ctx: { userId: string; amountPoints: number; source: string },
  note: string,
  idempotencyKey: string,
) {
  if (ctx.source === "roi") {
    // The isolated ROI wallet isn't backed by the shared idempotency-keyed
    // ledger, so its guard against double-refunding a retried job is the
    // same transaction that flips cryptoTransactions.status to "failed" —
    // the worker's outer status check (pending/pending_admin_approval only)
    // already stops a second run of the same job from reaching here.
    await tx
      .update(schema.users)
      .set({ roiWithdrawableBalance: sql`${schema.users.roiWithdrawableBalance} + ${ctx.amountPoints}` })
      .where(eq(schema.users.id, ctx.userId));
  } else {
    await post(tx, ctx.userId, "adjustment", ctx.amountPoints, { note, idempotencyKey });
  }
}

/**
 * The distribution worker. Concurrency > 1 is safe because slot assignment
 * uses FOR UPDATE SKIP LOCKED and every balance write locks its user row.
 */
const worker = new Worker<DistributionJob>(
  DISTRIBUTION_QUEUE,
  async (job) => {
    const data = job.data;
    switch (data.kind) {
      case "activate":
        return activate(data.userId);
      case "decide":
        return decideChoice(data.userId, data.choice);
      default:
        throw new Error(`Unknown job kind: ${(data as { kind: string }).kind}`);
    }
  },
  { connection, concurrency: 4 },
);

worker.on("completed", (job) => {
  console.log(`✓ ${job.name} ${job.id}`);
});
worker.on("failed", (job, err) => {
  console.error(`✗ ${job?.name} ${job?.id}: ${err.message}`);
});


ensureReconciliationSchedule()
  .then(() => console.log(`Reconciliation schedule registered (cron "${RECONCILIATION_CRON}").`))
  .catch((e) => console.error("Failed to register reconciliation schedule:", e.message));

ensureRoiSchedule()
  .then(() => console.log(`ROI plan schedule registered (cron "${ROI_CRON}").`))
  .catch((e) => console.error("Failed to register ROI plan schedule:", e.message));

// Payment Credit Worker
const paymentCreditWorker = new Worker<PaymentCreditJob>(
  PAYMENT_CREDIT_QUEUE,
  async (job) => {
    const { userId, paymentId, amountPoints, purpose } = job.data;

    // The row we wrote when the invoice was created is the only source of truth for WHO paid and
    // HOW MUCH. Nothing taken from a webhook payload or job may credit a different person.
    const [expected] = await db
      .select()
      .from(schema.cryptoTransactions)
      .where(eq(schema.cryptoTransactions.paymentId, paymentId))
      .limit(1);
    if (!expected) {
      console.error(`Payment ${paymentId}: no invoice of ours matches it, not credited`);
      return null;
    }
    if (expected.status === "completed") return null;
    if (expected.userId !== userId || expected.amountPoints !== amountPoints) {
      console.error(`Payment ${paymentId}: job (${userId}, ${amountPoints}) does not match the invoice (${expected.userId}, ${expected.amountPoints}), not credited`);
      return null;
    }

    // Re-verify with RazCrypto: it must be finished, it must be the order we created for this
    // member and amount, and the money received must cover the invoice.
    try {
      const paymentCheck = await getPaymentStatus(paymentId);
      if (paymentCheck.status !== "completed" && paymentCheck.status !== "success") {
        throw new Error(`Payment ${paymentId} not finished (status: ${paymentCheck.status}), skipping credit`);
      }
      if (paymentCheck.orderId !== undefined) {
        const [, oUser, oAmount] = String(paymentCheck.orderId).split(":");
        if (oUser !== expected.userId || Number(oAmount) !== expected.amountPoints) {
          console.error(`Payment ${paymentId}: gateway order "${paymentCheck.orderId}" does not belong to ${expected.userId}, not credited`);
          return null;
        }
        const due = Number(expected.amountUsdt);
        if (!(Number(paymentCheck.paidUsdt) >= due * 0.999)) {
          console.error(`Payment ${paymentId}: received ${paymentCheck.paidUsdt} but ${due} was due, not credited`);
          return null;
        }
      }
    } catch (verifyErr) {
      // If verification fails due to API error, let BullMQ retry
      console.error(`Payment verification failed for ${paymentId}:`, verifyErr);
      throw verifyErr;
    }

    let isActivation = false;
    let npSponsorId: string | null = null;

    const roiResult = await db.transaction(async (tx): Promise<InvestResult | null> => {
      const [ctx] = await tx
        .select()
        .from(schema.cryptoTransactions)
        .where(eq(schema.cryptoTransactions.paymentId, paymentId))
        .for("update");

      if (ctx && ctx.status === "completed") {
        return null;
      }

      const [user] = await tx
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, userId))
        .for("update");

      if (!user) {
        throw new Error(`User ${userId} not found`);
      }

      if (!ctx) return null; // checked above; never create a record for an unknown payment
      await tx
        .update(schema.cryptoTransactions)
        .set({ status: "completed", updatedAt: new Date() })
        .where(eq(schema.cryptoTransactions.id, ctx.id));

      // New income plan: the payment buys a package directly. It never touches the
      // old points wallet or the old slab activation below.
      if (purpose === "np_package") {
        const r = await activatePackageTx(tx, userId, amountPoints, new Date(), { origin: { kind: "gateway", cryptoTxId: ctx.id } });
        npSponsorId = r.directCredited > 0 ? r.sponsorId : null;
        return null;
      }

      if (user.status === "registered") {
        isActivation = true;
        const now = new Date();
        // Credit the activation deposit
        await post(tx, userId, "usdt_deposit", amountPoints, {
          note: `USDT Activation Deposit (ID: ${paymentId})`,
          idempotencyKey: `dep:${paymentId}`,
          createdAt: now,
        });

        // Run registration charges (debits 20 points)
        const { chargeRegistration, enterSlab } = await import("@/lib/distribution");
        await chargeRegistration(tx, userId, new Date(now.getTime() + 1000));

        // Run first-time slab 1 activation (debits 30 points)
        await enterSlab(tx, userId, 1, new Date(now.getTime() + 3000));
        return null;
      }

      await post(tx, userId, "usdt_deposit", amountPoints, {
        note: purpose === "roi_invest" ? `USDT Deposit for ROI investment (ID: ${paymentId})` : `USDT Deposit (ID: ${paymentId})`,
        idempotencyKey: `dep:${paymentId}`,
      });

      // Same guarded transaction as the credit above — a webhook/job retry
      // hits the ctx.status === "completed" early-return before ever
      // reaching here, so this can't double-invest.
      if (purpose === "roi_invest") {
        return investInRoiPlanTx(tx, userId, amountPoints, { source: "external" });
      }
      return null;
    });

    // Notify user of successful payment and activation
    if (isActivation) {
      await publishEvent(userId, { type: "entered", level: 1 });
    }
    if (roiResult && roiResult.directPaid > 0 && roiResult.sponsorId) {
      await publishEvent(roiResult.sponsorId, { type: "royalty_payout" });
    }
    if (npSponsorId) {
      await publishEvent(npSponsorId, { type: "royalty_payout" });
    }
    await publishEvent(userId, { type: "payment_update", status: "completed" });
  },
  { connection, concurrency: 4 }
);
paymentCreditWorker.on("completed", (job) => console.log(`✓ credit ${job.id}`));
paymentCreditWorker.on("failed", (job, err) => console.error(`✗ credit ${job?.id}: ${err.message}`));

// Payment Payout Worker (Concurrency = 1)
const paymentPayoutWorker = new Worker<PaymentPayoutJob>(
  PAYMENT_PAYOUT_QUEUE,
  async (job) => {
    const { cryptoTxId } = job.data;

    const [ctx] = await db
      .select()
      .from(schema.cryptoTransactions)
      .where(eq(schema.cryptoTransactions.id, cryptoTxId));

    if (!ctx || (ctx.status !== "pending" && ctx.status !== "pending_admin_approval")) {
      return;
    }

    await db
      .update(schema.cryptoTransactions)
      .set({ status: "processing", updatedAt: new Date() })
      .where(eq(schema.cryptoTransactions.id, cryptoTxId));

    if (!ctx.encryptedWalletAddress) {
      throw new Error(`Payout ${cryptoTxId} has no wallet address`);
    }

    let walletAddress = "";
    try {
      walletAddress = decrypt(ctx.encryptedWalletAddress);
    } catch (e) {
      console.error(`Failed to decrypt wallet address for payout ${cryptoTxId}`, e);
      await db.transaction(async (tx) => {
        await tx
          .update(schema.cryptoTransactions)
          .set({ status: "failed", updatedAt: new Date() })
          .where(eq(schema.cryptoTransactions.id, cryptoTxId));

        await refundFailedWithdrawal(tx, ctx, `Refund: Decryption failed for payout ${cryptoTxId}`, `refund:${cryptoTxId}`);
      });
      await publishEvent(ctx.userId, { type: "payment_update", status: "failed" });
      return;
    }

    const isMock = process.env.PAYMENT_GATEWAY_MODE === "mock" || !process.env.RAZ_PUBLIC_KEY;

    if (!isMock) {
      // In production, RazCrypto is non-custodial and settles directly to the admin wallet.
      // Thus, withdrawals must be approved/processed manually by the admin.
      await db
        .update(schema.cryptoTransactions)
        .set({
          status: "pending_admin_approval",
          updatedAt: new Date(),
        })
        .where(eq(schema.cryptoTransactions.id, cryptoTxId));

      await publishEvent(ctx.userId, { type: "payment_update", status: "pending_admin_approval" });
      return;
    }

    try {
      const payoutRes = await createPayout(
        walletAddress,
        Number(ctx.amountUsdt)
      );

      const payoutId = payoutRes.trackId;
      const txHash = payoutRes.txID;

      await db
        .update(schema.cryptoTransactions)
        .set({
          status: "completed",
          paymentId: payoutId,
          txHash,
          encryptedWalletAddress: null,
          hashedWalletAddress: hashWallet(walletAddress),
          updatedAt: new Date(),
        })
        .where(eq(schema.cryptoTransactions.id, cryptoTxId));

      await publishEvent(ctx.userId, { type: "payment_update", status: "completed" });
    } catch (apiError) {
      console.error(`RazCrypto payout API error for payout ${cryptoTxId}:`, apiError);

      // Atomically mark failed + refund with idempotency key to prevent double-refunds on retry
      await db.transaction(async (tx) => {
        await tx
          .update(schema.cryptoTransactions)
          .set({
            status: "failed",
            encryptedWalletAddress: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.cryptoTransactions.id, cryptoTxId));

        await refundFailedWithdrawal(tx, ctx, `Refund: Payout failed for transaction ${cryptoTxId}`, `refund:${cryptoTxId}`);
      });

      await publishEvent(ctx.userId, { type: "payment_update", status: "failed" });
    }
  },
  { connection, concurrency: 1 }
);
paymentPayoutWorker.on("completed", (job) => console.log(`✓ payout ${job.id}`));
paymentPayoutWorker.on("failed", (job, err) => console.error(`✗ payout ${job?.id}: ${err.message}`));

// Balance Reconciliation Worker (nightly cron)
const reconciliationWorker = new Worker(
  RECONCILIATION_QUEUE,
  async () => {
    const res = await reconcileBalances("cron");
    console.log(`✓ reconciliation: ${res.totalUsers} users checked, ${res.mismatchCount} mismatches`);
    return res;
  },
  { connection, concurrency: 1 },
);
reconciliationWorker.on("failed", (job, err) => console.error(`✗ reconciliation ${job?.id}: ${err.message}`));

// ROI Plan Worker (daily cron)
const roiWorker = new Worker(
  ROI_QUEUE,
  async () => {
    const res = await runRoiDailyDistribution("cron");
    console.log(
      `✓ roi-plan: ${res.investmentsProcessed} investments, ${res.dailyRecipients} daily paid (${res.dailyPaid}), ${res.levelPayouts} level payouts (${res.levelPaid})`,
    );
    return res;
  },
  { connection, concurrency: 1 },
);
roiWorker.on("failed", (job, err) => console.error(`✗ roi-plan ${job?.id}: ${err.message}`));

// New income plan worker (release Monday payouts, salary, royalty, pool)
ensureNpSchedule()
  .then(() => console.log("New income plan schedule registered."))
  .catch((e) => console.error("Failed to register new income plan schedule:", e.message));
const npWorker = new Worker(
  NP_QUEUE,
  async (job) => {
    if (job.name === "daily") {
      const released = await releaseDueIncome();
      const salary = await accrueSalary();
      console.log(`✓ np daily: released ${released.total} to ${released.members} members, salary ${salary.paid} to ${salary.members}`);
      return { released, salary };
    }
    if (job.name === "royalty") {
      const res = await accrueRoyalty();
      console.log(`✓ np royalty: ${res.paid} to ${res.members} members`);
      return res;
    }
    if (job.name === "pool") {
      const res = await distributePool();
      console.log(`✓ np pool: ${res.distributed} shared by ${res.members} members`);
      return res;
    }
    throw new Error(`Unknown np job ${job.name}`);
  },
  { connection, concurrency: 1 },
);
npWorker.on("failed", (job, err) => console.error(`✗ np ${job?.name} ${job?.id}: ${err.message}`));

console.log("Distribution, Payment, Reconciliation, ROI Plan and New Income Plan workers started. Waiting for jobs…");

const shutdown = async () => {
  console.log("Shutting down workers…");
  await Promise.all([
    worker.close(),
    paymentCreditWorker.close(),
    paymentPayoutWorker.close(),
    reconciliationWorker.close(),
    roiWorker.close(),
    npWorker.close(),
  ]);
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
