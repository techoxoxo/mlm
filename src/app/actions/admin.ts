"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession, hashPassword, genReferralCode } from "@/lib/auth";
import { activate, decideChoice, post } from "@/lib/distribution";
import { logAudit } from "@/lib/audit";

const { settings, slabs, users } = schema;

// Same env var and semantics as the login bypass in actions/auth.ts — an
// extra elevated-confirmation factor, not a per-admin credential.
const MASTER_PASSWORD = process.env.MASTER_PASSWORD;

async function requireAdmin() {
  const s = await getSession();
  if (!s || s.role !== "admin") throw new Error("Forbidden");
  return s;
}

// parse a numeric form field with bounds; ignore (return fallback) if invalid
function int(form: FormData, key: string, min: number, max: number, fallback: number): number {
  const n = Number(form.get(key));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export async function updateSettingsAction(form: FormData) {
  await requireAdmin();
  const [cur] = await db.select().from(settings).where(eq(settings.id, 1));
  const newValues = {
    idPinFee: int(form, "idPinFee", 0, 1_000_000, cur.idPinFee),
    sponsorReward: int(form, "sponsorReward", 0, cur.idPinFee, cur.sponsorReward),
    royaltyFee: int(form, "royaltyFee", 0, 1_000_000, cur.royaltyFee),
    royaltyReservePercent: int(form, "royaltyReservePercent", 0, 100, cur.royaltyReservePercent),
    reserveInactivityMonths: int(form, "reserveInactivityMonths", 1, 60, cur.reserveInactivityMonths),
    companyPercent: int(form, "companyPercent", 0, 100, cur.companyPercent),
    autoPlace: form.get("autoPlace") === "on",
  };
  await db
    .update(settings)
    .set({ ...newValues, updatedAt: new Date() })
    .where(eq(settings.id, 1));

  await logAudit({
    action: "update_settings",
    targetType: "settings",
    targetId: "1",
    before: { idPinFee: cur.idPinFee, sponsorReward: cur.sponsorReward, royaltyFee: cur.royaltyFee, royaltyReservePercent: cur.royaltyReservePercent, reserveInactivityMonths: cur.reserveInactivityMonths, companyPercent: cur.companyPercent, autoPlace: cur.autoPlace },
    after: newValues,
  });

  revalidatePath("/admin/settings");
  revalidatePath("/admin");
}

export async function updateRoyaltyTierAction(form: FormData) {
  await requireAdmin();
  const minDirects = Number(form.get("minDirects"));
  if (!Number.isInteger(minDirects)) return;

  const [cur] = await db.select().from(schema.royaltyTiers).where(eq(schema.royaltyTiers.minDirects, minDirects));
  const newValues = {
    percent: int(form, "percent", 0, 100, 0),
    label: String(form.get("label") || "").trim().slice(0, 40) || "Rank",
  };

  await db
    .update(schema.royaltyTiers)
    .set(newValues)
    .where(eq(schema.royaltyTiers.minDirects, minDirects));

  await logAudit({
    action: "update_royalty_tier",
    targetType: "royalty_tier",
    targetId: String(minDirects),
    before: cur ? { percent: cur.percent, label: cur.label } : null,
    after: newValues,
  });

  revalidatePath("/admin/royalty");
}

/**
 * Spawn N simulated players, sponsor each by a random existing user (forming a
 * referral tree), activate them through the queue, then run a few rounds of
 * "upgrade" decisions so the matrix grows in depth. For demos/load testing.
 */
export async function simulateAction(form: FormData): Promise<{ created: number; error?: string }> {
  await requireAdmin();
  const count = Math.max(1, Math.min(200, Number(form.get("count") || 10)));

  // pool of potential sponsors = existing players (+ admin as fallback root)
  const pool = (await db.select({ id: users.id }).from(users)).map((u) => u.id);

  // pre-generate ids so sponsors can reference earlier members of the same
  // batch, then insert everyone in one round-trip
  const pw = await hashPassword("sim1234");
  const rows = Array.from({ length: count }, (_, i) => {
    const id = crypto.randomUUID();
    const sponsorId = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    pool.push(id);
    const tag = `${Date.now().toString(36)}${i}`;
    return {
      id,
      name: `Sim ${tag}`,
      email: `sim_${tag}@sim.local`,
      passwordHash: pw,
      sponsorId,
      referralCode: genReferralCode(),
      status: "registered" as const,
    };
  });
  await db.insert(users).values(rows);
  const created = rows.map((r) => r.id);

  // activate everyone directly (no queue needed)
  await Promise.all(created.map((id) => activate(id).catch(() => null)));

  // a few upgrade rounds for whoever completed a slab
  for (let round = 0; round < 3; round++) {
    const pending = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`${users.pendingChoiceSlab} is not null and ${users.email} like '%@sim.local'`);
    if (!pending.length) break;
    await Promise.all(pending.map((p) => decideChoice(p.id, "upgrade").catch(() => null)));
  }

  await logAudit({
    action: "simulate_users",
    targetType: "system",
    after: { count: created.length },
  });

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  return { created: created.length };
}

/** Wipe all players + game data, back to a fresh 0-user system. Keeps admin, slabs, tiers, settings. */
export async function resetSystemAction() {
  await requireAdmin();

  // Snapshot counts before wipe for audit
  const [{ userCount }] = await db.select({ userCount: sql<number>`count(*)::int` }).from(users).where(sql`role = 'user'`);
  const [{ txCount }] = await db.select({ txCount: sql<number>`count(*)::int` }).from(schema.transactions);

  await db.execute(sql`truncate ${schema.transactions}, ${schema.slots}, ${schema.slabCompletions}, ${schema.royaltyRuns}, ${schema.royaltyPayouts}, ${schema.cryptoTransactions} restart identity`);
  await db.delete(users).where(sql`role = 'user'`);
  await db
    .update(users)
    .set({ pointsBalance: 0, currentSlab: 0, pendingChoiceSlab: null, lastStageClearedAt: null, lastReserveRewardAt: null })
    .where(sql`role = 'admin'`);
  await db.update(schema.pools).set({ royaltyPool: 0, royaltyReserve: 0 }).where(eq(schema.pools.id, 1));
  // restart member-code numbering after the surviving (admin) row
  await db.execute(sql`select setval(pg_get_serial_sequence('users','serial_no'), coalesce((select max(serial_no) from ${users}),1))`);

  await logAudit({
    action: "reset_system",
    targetType: "system",
    before: { usersDeleted: userCount, transactionsTruncated: txCount },
    note: "Full system reset — all user data and game state wiped",
  });

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  revalidatePath("/admin/matrix");
  return { ok: true as const };
}

export async function runRankRoyaltyAction() {
  await requireAdmin();
  const { distributeRankRoyalty } = await import("@/lib/royalty");
  try {
    const res = await distributeRankRoyalty();

    await logAudit({
      action: "run_rank_royalty",
      targetType: "royalty",
      after: {
        poolBefore: res.poolBefore,
        reserveAdded: res.reserveAdded,
        rankDistributed: res.rankDistributed,
        rankRecipients: res.rankRecipients,
      },
    });

    revalidatePath("/admin/royalty");
    revalidatePath("/admin");
    return { ok: true as const, res };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }
}

export async function runReserveRoyaltyAction() {
  await requireAdmin();
  const { distributeReserveRoyalty } = await import("@/lib/royalty");
  try {
    const res = await distributeReserveRoyalty();

    await logAudit({
      action: "run_reserve_royalty",
      targetType: "royalty",
      after: {
        reserveBefore: res.reserveBefore,
        reserveDistributed: res.reserveDistributed,
        reserveRecipients: res.reserveRecipients,
      },
    });

    revalidatePath("/admin/royalty");
    revalidatePath("/admin");
    return { ok: true as const, res };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }
}

export async function updateSlabAction(form: FormData) {
  await requireAdmin();
  const level = Number(form.get("level"));
  if (!Number.isInteger(level)) return;
  const [cur] = await db.select().from(slabs).where(eq(slabs.level, level));
  if (!cur) return;
  const name = String(form.get("name") || "").trim().slice(0, 40) || cur.name;
  const newValues = {
    name,
    fee: int(form, "fee", 1, 100_000_000, cur.fee),
    slots: int(form, "slots", 1, 1024, cur.slots),
    referralBonus: int(form, "referralBonus", 0, 1_000_000, cur.referralBonus),
    exitPercent: int(form, "exitPercent", 0, 100, cur.exitPercent),
    upgradeTakePercent: int(form, "upgradeTakePercent", 0, 100, cur.upgradeTakePercent),
    active: form.get("active") === "on",
  };

  await db.update(slabs).set(newValues).where(eq(slabs.level, level));

  await logAudit({
    action: "update_slab",
    targetType: "slab",
    targetId: String(level),
    before: { name: cur.name, fee: cur.fee, slots: cur.slots, referralBonus: cur.referralBonus, exitPercent: cur.exitPercent, upgradeTakePercent: cur.upgradeTakePercent, active: cur.active },
    after: newValues,
  });

  revalidatePath("/admin/slabs");
  revalidatePath("/admin");
}

export async function runReconciliationAction(autoFix = false) {
  await requireAdmin();
  const { reconcileBalances } = await import("@/lib/reconciliation");
  try {
    const res = await reconcileBalances("admin", autoFix);

    await logAudit({
      action: "run_reconciliation",
      targetType: "system",
      after: {
        totalUsers: res.totalUsers,
        mismatchCount: res.mismatchCount,
        autoFixed: res.autoFixed,
        mismatches: res.mismatches.slice(0, 20), // cap for audit size
      },
    });

    revalidatePath("/admin");
    return { ok: true as const, res };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }
}

export async function toggleAutoUpgradeAction(userId: string, autoUpgrade: boolean) {
  await requireAdmin();
  const [cur] = await db.select({ autoUpgrade: users.autoUpgrade }).from(users).where(eq(users.id, userId));

  await db
    .update(users)
    .set({ autoUpgrade })
    .where(eq(users.id, userId));

  await logAudit({
    action: "toggle_auto_upgrade",
    targetType: "user",
    targetId: userId,
    before: { autoUpgrade: cur?.autoUpgrade },
    after: { autoUpgrade },
  });

  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
}

/**
 * Soft-delete/freeze a user: blocks login outright and excludes them from
 * every earning/eligibility check across all plans (main plan slot credits +
 * referral bonuses, royalty, ROI plan) — see the `frozen` column comment in
 * schema.ts for the full list of gates. Nothing is deleted; unfreezing
 * restores normal behavior with all history intact.
 *
 * Freezing requires the master password (same elevated-confirmation factor
 * as ROI investment reversal) since it locks a real member out of their
 * account. Unfreezing is the restorative direction and doesn't require it.
 */
export async function setUserFrozenAction(userId: string, frozen: boolean, masterPassword: string, reason?: string) {
  await requireAdmin();
  if (frozen && (!MASTER_PASSWORD || masterPassword !== MASTER_PASSWORD)) {
    throw new Error("Incorrect master password");
  }
  const [cur] = await db.select({ frozen: users.frozen }).from(users).where(eq(users.id, userId));
  if (!cur) throw new Error("User not found");

  await db
    .update(users)
    .set({
      frozen,
      frozenAt: frozen ? sql`now()` : null,
      frozenReason: frozen ? (reason?.trim() || null) : null,
    })
    .where(eq(users.id, userId));

  await logAudit({
    action: frozen ? "freeze_user" : "unfreeze_user",
    targetType: "user",
    targetId: userId,
    before: { frozen: cur.frozen },
    after: { frozen, reason: frozen ? reason : undefined },
  });

  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
}

/**
 * Manually approve a pending crypto deposit transaction.
 * This triggers the same BullMQ worker registration/credit logic as a real webhook.
 */
export async function manuallyApproveDepositAction(paymentId: string) {
  try {
    await requireAdmin();

    const [ctx] = await db
      .select()
      .from(schema.cryptoTransactions)
      .where(eq(schema.cryptoTransactions.paymentId, paymentId))
      .limit(1);

    if (!ctx) {
      return { ok: false, error: "Transaction not found" };
    }
    if (ctx.status === "completed") {
      return { ok: false, error: "Transaction is already completed" };
    }
    if (ctx.type !== "deposit") {
      return { ok: false, error: "Only deposit transactions can be manually approved" };
    }

    // Import enqueuePaymentCredit to trigger activation/credit flow via background worker
    const { enqueuePaymentCredit } = await import("@/lib/queue");
    await enqueuePaymentCredit(ctx.userId, paymentId, ctx.amountPoints);

    await logAudit({
      action: "manual_approve_deposit",
      targetType: "crypto_transaction",
      targetId: ctx.id,
      before: { status: ctx.status },
      after: { status: "completed" }
    });

    revalidatePath("/admin/payments");
    revalidatePath("/admin/users");
    return { ok: true };
  } catch (err) {
    console.error("manuallyApproveDepositAction failed:", err);
    return { ok: false, error: (err as Error).message };
  }
}

/**
 * Delete a user profile who has not completed their activation payment (status is "registered").
 * Cleans up slots, transactions, and user record to avoid database inconsistencies.
 * Requires the master password since this is a real, irreversible deletion.
 */
export async function deleteRegisteredUserAction(userId: string, masterPassword: string) {
  try {
    await requireAdmin();
    if (!MASTER_PASSWORD || masterPassword !== MASTER_PASSWORD) {
      return { ok: false, error: "Incorrect master password" };
    }

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      return { ok: false, error: "User not found" };
    }
    if (user.status !== "registered") {
      return { ok: false, error: "Only unregistered/unpaid members can be deleted" };
    }

    await db.transaction(async (tx) => {
      // Delete any associated slots (should be none for registered, but safe check)
      await tx.delete(schema.slots).where(eq(schema.slots.ownerId, userId));
      // Delete any associated transactions
      await tx.delete(schema.transactions).where(eq(schema.transactions.userId, userId));
      // Delete any associated crypto transactions
      await tx.delete(schema.cryptoTransactions).where(eq(schema.cryptoTransactions.userId, userId));
      // Delete the user record
      await tx.delete(users).where(eq(users.id, userId));
    });

    await logAudit({
      action: "delete_unregistered_user",
      targetType: "user",
      targetId: userId,
      before: { name: user.name, email: user.email, status: user.status },
      after: null
    });

    revalidatePath("/admin/users");
    return { ok: true };
  } catch (err) {
    console.error("deleteRegisteredUserAction failed:", err);
    return { ok: false, error: (err as Error).message };
  }
}

/**
 * Manually activate a registered user without requiring a payment gateway transaction.
 * Deducts the registration and slab 1 activation fees, sets status to "active",
 * and places them in the global FIFO matrix.
 */
export async function manuallyActivateUserAction(userId: string) {
  try {
    await requireAdmin();

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      return { ok: false, error: "User not found" };
    }
    if (user.status !== "registered") {
      return { ok: false, error: "User is already active" };
    }

    const payId = `manual_act_${crypto.randomUUID().slice(0, 8)}`;

    await db.transaction(async (tx) => {
      // 1. Create a successful mock/manual payment log
      await tx.insert(schema.cryptoTransactions).values({
        userId,
        type: "deposit",
        status: "completed",
        amountUsdt: "50.000000",
        amountPoints: 50,
        network: "bep20",
        gateway: "razcrypto",
        paymentId: payId,
        updatedAt: new Date(),
      });

      const now = new Date();
      // 2. Post the 50 USDT deposit credit to points balance
      await post(tx, userId, "usdt_deposit", 50, {
        note: `USDT Manual Activation Deposit (ID: ${payId})`,
        idempotencyKey: `dep:${payId}`,
        createdAt: now,
      });

      // 3. Charge registration fees (debits 20 points)
      const { chargeRegistration, enterSlab } = await import("@/lib/distribution");
      await chargeRegistration(tx, userId, new Date(now.getTime() + 1000));

      // 4. Activate into Slab 1 (debits 30 points)
      await enterSlab(tx, userId, 1, new Date(now.getTime() + 3000));
    });

    // 5. Notify the active user session of entered status
    const { publishEvent } = await import("@/lib/events");
    await publishEvent(userId, { type: "entered", level: 1 });

    await logAudit({
      action: "manual_activate_user",
      targetType: "user",
      targetId: userId,
      before: { status: "registered" },
      after: { status: "active" }
    });

    revalidatePath(`/admin/users/${userId}`);
    revalidatePath("/admin/users");
    revalidatePath("/admin/payments");
    return { ok: true };
  } catch (err) {
    console.error("manuallyActivateUserAction failed:", err);
    return { ok: false, error: (err as Error).message };
  }
}

/**
 * Manually fund + invest a user into the ROI plan without requiring a
 * payment gateway transaction — same pattern as manuallyActivateUserAction:
 * credits a mock completed USDT deposit for the exact amount, then invests
 * it (which pays the sponsor's direct income and applies the boost/cap logic
 * exactly as a real investment would).
 */
export async function manuallyInvestRoiPlanAction(userId: string, amount: number) {
  try {
    await requireAdmin();

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) return { ok: false, error: "User not found" };

    const { getRoiSettings, investInRoiPlan } = await import("@/lib/roiPlan");
    const cfg = await getRoiSettings();
    if (amount < cfg.minInvest || amount > cfg.maxInvest || amount % cfg.investStep !== 0) {
      return {
        ok: false,
        error: `Amount must be between ${cfg.minInvest} and ${cfg.maxInvest}, in multiples of ${cfg.investStep}`,
      };
    }

    const payId = `manual_roi_${crypto.randomUUID().slice(0, 8)}`;

    await db.transaction(async (tx) => {
      await tx.insert(schema.cryptoTransactions).values({
        userId,
        type: "deposit",
        status: "completed",
        amountUsdt: amount.toFixed(6),
        amountPoints: amount,
        network: "bep20",
        gateway: "razcrypto",
        paymentId: payId,
        updatedAt: new Date(),
      });

      await post(tx, userId, "usdt_deposit", amount, {
        note: `Manual ROI plan funding (ID: ${payId})`,
        idempotencyKey: `dep:${payId}`,
      });
    });

    const res = await investInRoiPlan(userId, amount, { source: "external" });

    await logAudit({
      action: "manual_roi_investment",
      targetType: "user",
      targetId: userId,
      after: { amount, investmentId: res.investmentId, directPaid: res.directPaid },
    });

    revalidatePath(`/admin/users/${userId}`);
    revalidatePath("/admin/roi-plan");
    revalidatePath("/admin/payments");
    return { ok: true as const, res };
  } catch (err) {
    console.error("manuallyInvestRoiPlanAction failed:", err);
    return { ok: false as const, error: (err as Error).message };
  }
}

/**
 * Reverses a single ROI plan investment — refunds its principal to the
 * user's withdrawable wallet and stops it from earning further. Requires the
 * master password (same env var as the login bypass) as a second factor on
 * top of an admin session, since this moves real money and can't be undone
 * by clicking it again.
 */
export async function reverseRoiInvestmentAction(investmentId: string, masterPassword: string) {
  try {
    const admin = await requireAdmin();

    if (!MASTER_PASSWORD || masterPassword !== MASTER_PASSWORD) {
      return { ok: false as const, error: "Incorrect master password" };
    }

    const { reverseRoiInvestment } = await import("@/lib/roiPlan");
    const res = await reverseRoiInvestment(investmentId);

    await logAudit({
      action: "reverse_roi_investment",
      targetType: "roi_investment",
      targetId: investmentId,
      before: { userId: res.userId, amount: res.amount, active: true },
      after: { active: false, refundedToWallet: res.amount },
      note: `Reversed by admin ${admin.email}`,
    });

    revalidatePath(`/admin/users/${res.userId}`);
    revalidatePath("/admin/roi-plan");
    return { ok: true as const, res };
  } catch (err) {
    console.error("reverseRoiInvestmentAction failed:", err);
    return { ok: false as const, error: (err as Error).message };
  }
}

/** Daily ROI payout on/off. Does NOT touch whether new investments are accepted. */
export async function toggleRoiPlanEnabledAction() {
  await requireAdmin();
  const [cur] = await db.select().from(schema.roiSettings).where(eq(schema.roiSettings.id, 1));
  const enabled = !cur.enabled;
  await db.update(schema.roiSettings).set({ enabled, updatedAt: new Date() }).where(eq(schema.roiSettings.id, 1));
  await logAudit({ action: "toggle_roi_payout_enabled", targetType: "roi_settings", targetId: "1", before: { enabled: cur.enabled }, after: { enabled } });
  revalidatePath("/admin/roi-plan");
  revalidatePath("/admin");
  revalidatePath("/dashboard/roi-plan");
  return { enabled };
}

/** New ROI investments open/closed. Does NOT touch the daily payout to existing investors. */
export async function toggleRoiInvestingAction() {
  await requireAdmin();
  const [cur] = await db.select().from(schema.roiSettings).where(eq(schema.roiSettings.id, 1));
  const investingOpen = !cur.investingOpen;
  await db.update(schema.roiSettings).set({ investingOpen, updatedAt: new Date() }).where(eq(schema.roiSettings.id, 1));
  await logAudit({ action: "toggle_roi_investing_open", targetType: "roi_settings", targetId: "1", before: { investingOpen: cur.investingOpen }, after: { investingOpen } });
  revalidatePath("/admin/roi-plan");
  revalidatePath("/admin");
  revalidatePath("/dashboard/roi-plan");
  return { investingOpen };
}

export async function updateRoiSettingsAction(form: FormData) {
  await requireAdmin();
  const [cur] = await db.select().from(schema.roiSettings).where(eq(schema.roiSettings.id, 1));

  const minInvest = int(form, "minInvest", 1, 1_000_000, cur.minInvest);
  const maxInvest = int(form, "maxInvest", minInvest, 1_000_000, cur.maxInvest);
  const investStep = int(form, "investStep", 1, maxInvest, cur.investStep);

  const numField = (key: string, fallback: string) => {
    const raw = form.get(key);
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? n.toFixed(3) : fallback;
  };

  const newValues = {
    minInvest,
    maxInvest,
    investStep,
    baseDailyRoiPercent: numField("baseDailyRoiPercent", cur.baseDailyRoiPercent),
    boostedDailyRoiPercent: numField("boostedDailyRoiPercent", cur.boostedDailyRoiPercent),
    directIncomePercent: int(form, "directIncomePercent", 0, 100, cur.directIncomePercent),
    boostThresholdUsdt: int(form, "boostThresholdUsdt", 0, 10_000_000, cur.boostThresholdUsdt),
    capMultiplier: int(form, "capMultiplier", 1, 100, cur.capMultiplier),
  };

  await db
    .update(schema.roiSettings)
    .set({ ...newValues, updatedAt: new Date() })
    .where(eq(schema.roiSettings.id, 1));

  await logAudit({
    action: "update_roi_settings",
    targetType: "roi_settings",
    targetId: "1",
    before: cur,
    after: newValues,
  });

  revalidatePath("/admin/roi-plan");
}

export async function updateRoiLevelTierAction(form: FormData) {
  await requireAdmin();
  const level = Number(form.get("level"));
  if (!Number.isInteger(level)) return;

  const [cur] = await db.select().from(schema.roiLevelTiers).where(eq(schema.roiLevelTiers.level, level));
  const raw = Number(form.get("percent"));
  const percent = Number.isFinite(raw) && raw >= 0 && raw <= 100 ? raw.toFixed(3) : (cur?.percent ?? "0.000");

  await db
    .update(schema.roiLevelTiers)
    .set({ percent })
    .where(eq(schema.roiLevelTiers.level, level));

  await logAudit({
    action: "update_roi_level_tier",
    targetType: "roi_level_tier",
    targetId: String(level),
    before: cur ? { percent: cur.percent } : null,
    after: { percent },
  });

  revalidatePath("/admin/roi-plan");
}

export async function runRoiDistributionAction(upToDateKey?: string) {
  await requireAdmin();
  const { runRoiDailyDistribution } = await import("@/lib/roiPlan");
  try {
    const res = await runRoiDailyDistribution("admin", upToDateKey || undefined);

    await logAudit({
      action: "run_roi_distribution",
      targetType: "roi_plan",
      after: res,
    });

    revalidatePath("/admin/roi-plan");
    return { ok: true as const, res };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }
}

export async function reverseExitAction(userId: string) {
  try {
    await requireAdmin();

    const { reverseExit } = await import("@/lib/distribution");
    await reverseExit(userId);

    await logAudit({
      action: "reverse_exit",
      targetType: "user",
      targetId: userId,
      before: { status: "exited" },
      after: { status: "active" },
    });

    revalidatePath(`/admin/users/${userId}`);
    revalidatePath("/admin/users");
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (err) {
    console.error("reverseExitAction failed:", err);
    return { ok: false, error: (err as Error).message };
  }
}
