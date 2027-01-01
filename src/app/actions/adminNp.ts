"use server";

import { revalidatePath } from "next/cache";
import { and, eq, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/ratelimit";
import { verifyMasterPassword } from "@/lib/masterPassword";
import { loadConfig } from "@/lib/newPlan/core";
import { activatePackageTx, releaseDueIncome } from "@/lib/newPlan/engine";
import { withTxRetry } from "@/lib/distribution";
import { accrueRoyalty, accrueSalary } from "@/lib/newPlan/rewards";
import { creditBonanza, distributePool, setPoolEligible } from "@/lib/newPlan/pool";
import { approveWithdrawal, markWithdrawalPaid, rejectWithdrawal } from "@/lib/newPlan/withdraw";
import { DEFAULT_LEVEL_PERCENTS, DEFAULT_REWARD_TIERS } from "@/lib/newPlan/rules";

const { npSettings, npLevelTiers, npRewardTiers, npMembers, users } = schema;

type Res = { ok: true; message?: string } | { ok: false; error: string };

/** Every new-plan admin change: admin session + master password + audit row. */
async function guarded(masterPassword: string, action: string, target: { type: string; id?: string }, fn: () => Promise<{ before?: unknown; after?: unknown; message?: string }>): Promise<Res> {
  try {
    const s = await getSession();
    if (!s || s.role !== "admin") return { ok: false, error: "Forbidden" };
    // Slow down guessing: 30 attempts per admin per 15 minutes (a long random password cannot be guessed at that rate, and bulk approvals still work).
    const rl = await rateLimit(`np-master:${s.uid}`, 30, 900);
    if (!rl.ok) return { ok: false, error: `Too many attempts. Try again in ${Math.ceil(rl.retryAfter / 60)} min` };
    if (!verifyMasterPassword(masterPassword)) return { ok: false, error: "Incorrect master password" };
    const out = await fn();
    await logAudit({ action, targetType: target.type, targetId: target.id, before: out.before, after: out.after, note: `By admin ${s.email}` });
    revalidatePath("/admin/np", "layout");
    return { ok: true, message: out.message };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function setNpEnabledAction(enabled: boolean, masterPassword: string): Promise<Res> {
  return guarded(masterPassword, "np_set_enabled", { type: "np_settings", id: "1" }, async () => {
    const cur = await loadConfig();
    const now = new Date();
    // remember the first launch: registrations before it are old-plan accounts
    await db.insert(npSettings).values({ id: 1, enabled, launchedAt: enabled ? now : null }).onConflictDoUpdate({ target: npSettings.id, set: { enabled, updatedAt: now, ...(enabled ? { launchedAt: sql`coalesce(${npSettings.launchedAt}, ${now.toISOString()}::timestamptz)` } : {}) } });
    return { before: { enabled: cur.enabled }, after: { enabled } };
  });
}

const num = (f: FormData, k: string, min: number, max: number, fb: number) => {
  const n = Number(f.get(k));
  return Number.isFinite(n) && f.get(k) !== "" && f.get(k) !== null ? Math.min(max, Math.max(min, n)) : fb;
};

export async function updateNpSettingsAction(form: FormData): Promise<Res> {
  return guarded(String(form.get("masterPassword") ?? ""), "np_update_settings", { type: "np_settings", id: "1" }, async () => {
    const cur = await loadConfig();
    const c = cur.settings;
    const values = {
      capNonWorking: Math.round(num(form, "capNonWorking", 1, 50, c.capNonWorking)),
      capWorking: Math.round(num(form, "capWorking", 1, 50, c.capWorking)),
      directPercent: num(form, "directPercent", 0, 100, c.directPercent).toString(),
      spinBasePercent: num(form, "spinBasePercent", 0, 100, c.spinBasePercent).toString(),
      spinMaxPercent: num(form, "spinMaxPercent", 0, 100, c.spinMaxPercent).toString(),
      spinBonusProbability: num(form, "spinBonusProbability", 0, 1, c.spinBonusProbability).toString(),
      minWithdraw: Math.round(num(form, "minWithdraw", 1, 1_000_000, c.minWithdraw)),
      withdrawStep: Math.round(num(form, "withdrawStep", 1, 1_000_000, c.withdrawStep)),
      greenWalletPercent: num(form, "greenWalletPercent", 0, 100, c.greenWalletPercent).toString(),
      poolPercent: num(form, "poolPercent", 0, 100, c.poolPercent).toString(),
      maxLegPercent: Math.round(num(form, "maxLegPercent", 51, 99, c.maxLegPercent)),
      minPackage: Math.round(num(form, "minPackage", 1, 10_000_000, c.minPackage)),
      packageStep: Math.round(num(form, "packageStep", 1, 10_000_000, c.packageStep)),
      maxPackage: Math.round(num(form, "maxPackage", 1, 10_000_000, c.maxPackage)),
      timezone: String(form.get("timezone") || c.timezone),
    };
    if (Number(values.spinMaxPercent) < Number(values.spinBasePercent)) throw new Error("Spin maximum must be at least the base rate");
    if (Number(values.greenWalletPercent) + Number(values.poolPercent) > 100) throw new Error("Withdrawal deduction cannot exceed 100%");
    try { new Intl.DateTimeFormat("en", { timeZone: values.timezone }); } catch { throw new Error("Unknown timezone"); }

    // level income (15) and reward steps (9): written as explicit rows
    const levels = DEFAULT_LEVEL_PERCENTS.map((_, i) => ({ level: i + 1, percent: num(form, `level_${i + 1}`, 0, 100, cur.levelPercents[i] ?? 0).toString() }));
    const tiers = DEFAULT_REWARD_TIERS.map((d) => {
      const t = cur.rewardTiers.find((x) => x.step === d.step) ?? d;
      return {
        step: d.step,
        teamBusiness: Math.round(num(form, `r${d.step}_business`, 1, 1e10, t.teamBusiness)),
        reward: Math.round(num(form, `r${d.step}_reward`, 0, 1e10, t.reward)),
        salaryPerDay: num(form, `r${d.step}_salary`, 0, 1e9, t.salaryPerDay).toString(),
        royaltyPerWeek: num(form, `r${d.step}_royalty`, 0, 1e9, t.royaltyPerWeek).toString(),
      };
    });
    const sorted = tiers.every((t, i) => i === 0 || t.teamBusiness > tiers[i - 1].teamBusiness);
    if (!sorted) throw new Error("Team business must increase with every reward step");

    await db.transaction(async (tx) => {
      await tx.insert(npSettings).values({ id: 1, ...values }).onConflictDoUpdate({ target: npSettings.id, set: { ...values, updatedAt: new Date() } });
      await tx.delete(npLevelTiers);
      await tx.insert(npLevelTiers).values(levels);
      await tx.delete(npRewardTiers);
      await tx.insert(npRewardTiers).values(tiers);
    });
    return { before: { settings: cur.settings, levels: cur.levelPercents, rewards: cur.rewardTiers }, after: { values, levels, tiers }, message: "Settings saved" };
  });
}

export async function setSalaryPausedAction(userId: string, paused: boolean, masterPassword: string): Promise<Res> {
  return guarded(masterPassword, paused ? "np_pause_salary" : "np_resume_salary", { type: "np_member", id: userId }, async () => {
    await db.update(npMembers).set({ salaryPaused: paused }).where(eq(npMembers.userId, userId));
    return { after: { salaryPaused: paused } };
  });
}

export async function setPoolEligibleAction(userId: string, eligible: boolean, masterPassword: string): Promise<Res> {
  return guarded(masterPassword, "np_set_pool_eligible", { type: "np_member", id: userId }, async () => {
    await setPoolEligible(userId, eligible);
    return { after: { poolEligible: eligible } };
  });
}

export async function approveNpWithdrawalAction(id: string, masterPassword: string): Promise<Res> {
  return guarded(masterPassword, "np_approve_withdrawal", { type: "np_withdrawal", id }, async () => {
    await approveWithdrawal(id);
    return { after: { status: "approved" } };
  });
}

export async function markNpWithdrawalPaidAction(id: string, txId: string, masterPassword: string): Promise<Res> {
  return guarded(masterPassword, "np_mark_withdrawal_paid", { type: "np_withdrawal", id }, async () => {
    await markWithdrawalPaid(id, txId);
    return { after: { status: "paid", txId: txId.trim() } };
  });
}

export async function rejectNpWithdrawalAction(id: string, note: string, masterPassword: string): Promise<Res> {
  return guarded(masterPassword, "np_reject_withdrawal", { type: "np_withdrawal", id }, async () => {
    if (!note.trim()) throw new Error("A reason is required");
    await rejectWithdrawal(id, note.trim());
    return { after: { status: "rejected", note } };
  });
}

export async function distributeNpPoolAction(masterPassword: string): Promise<Res> {
  return guarded(masterPassword, "np_distribute_pool", { type: "np_pool", id: "1" }, async () => {
    const r = await distributePool();
    return { after: r, message: r.distributed > 0 ? `Shared ${r.distributed.toFixed(2)} among ${r.members} members` : "Nothing to share (empty pool or already shared today)" };
  });
}

export async function runNpJobAction(job: "release" | "salary" | "royalty", masterPassword: string): Promise<Res> {
  return guarded(masterPassword, `np_run_${job}`, { type: "np_job", id: job }, async () => {
    const r = job === "release" ? await releaseDueIncome() : job === "salary" ? await accrueSalary() : await accrueRoyalty();
    return { after: r, message: `${job} done: ${JSON.stringify(r)}` };
  });
}

export async function creditNpBonanzaAction(form: FormData): Promise<Res> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const amount = Number(form.get("amount"));
  const campaign = String(form.get("campaign") ?? "").trim();
  return guarded(String(form.get("masterPassword") ?? ""), "np_credit_bonanza", { type: "np_member", id: email }, async () => {
    if (!email || !campaign || !(amount > 0)) throw new Error("Email, campaign and a positive amount are required");
    const [u] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`);
    if (!u) throw new Error("No user with that email");
    const [m] = await db.select({ p: npMembers.packageAmount }).from(npMembers).where(eq(npMembers.userId, u.id));
    if (!m || m.p <= 0) throw new Error("That user has no package in the new plan");
    const key = `${campaign.toLowerCase().replace(/[^a-z0-9]+/g, "-")}:${Date.now()}`;
    const r = await creditBonanza(u.id, amount, campaign, key);
    return { after: { email, amount: r.credited, campaign }, message: `Credited ${r.credited} to ${email}` };
  });
}

/**
 * Start a plan for a member who registered but never bought a package.
 * `paid`: true  = the company received the money outside the site (counts as new business, pays the sponsor's direct income);
 *         false = complimentary start (no direct income, no team business), like a Green Wallet top-up.
 */
export async function startNpPlanAction(userId: string, amount: number, paid: boolean, masterPassword: string): Promise<Res> {
  void paid; // every start counts as paid business; kept so existing callers keep working
  return guarded(masterPassword, "np_admin_start_plan", { type: "np_member", id: userId }, async () => {
    const cfg = await loadConfig();
    const { minPackage, maxPackage, packageStep } = cfg.settings;
    if (!Number.isInteger(amount) || amount < minPackage || amount > maxPackage || amount % packageStep !== 0) {
      throw new Error(`Package must be between ${minPackage} and ${maxPackage}, in multiples of ${packageStep}`);
    }
    const r = await withTxRetry(() =>
      db.transaction(async (tx) => {
        const [u] = await tx.select({ id: users.id, role: users.role, frozen: users.frozen }).from(users).where(eq(users.id, userId)).for("update");
        if (!u) throw new Error("User not found");
        if (u.role === "admin") throw new Error("Admins cannot hold a package");
        const [m] = await tx.select({ p: npMembers.packageAmount }).from(npMembers).where(eq(npMembers.userId, userId));
        if (m && m.p > 0) throw new Error("This member already has a package");
        return activatePackageTx(tx, userId, amount, new Date(), { fresh: true, origin: { kind: "admin", adminId: (await getSession())!.uid, note: "Started by admin without a gateway payment" } });
      }),
    );
    return {
      before: { packageAmount: 0 },
      after: { packageAmount: amount, paid, packageId: r.packageId, directCredited: r.directCredited },
      message: `Plan started with ${amount}`,
    };
  });
}

/**
 * Delete an account that never started a plan. Refuses anything that has money, a package,
 * a team under it, or a completed payment, so a real member can never be removed from here.
 */
export async function deleteUnstartedUserAction(userId: string, masterPassword: string): Promise<Res> {
  return guarded(masterPassword, "np_delete_unstarted_user", { type: "user", id: userId }, async () => {
    const snap = await db.transaction(async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
      if (!u) throw new Error("User not found");
      if (u.role !== "user") throw new Error("Only normal member accounts can be deleted here");
      const count = async (q: ReturnType<typeof sql>) => Number(((await tx.execute(q)).rows[0] as { n: number }).n);
      if ((await count(sql`select count(*)::int as n from users where sponsor_id = ${userId}`)) > 0) throw new Error("Someone joined under this account, so it cannot be deleted");
      const blockers: [string, ReturnType<typeof sql>][] = [
        ["has a package", sql`select count(*)::int as n from np_packages where user_id = ${userId}`],
        ["has withdrawals", sql`select count(*)::int as n from np_withdrawals where user_id = ${userId}`],
        ["has an old-plan investment", sql`select count(*)::int as n from roi_investments where user_id = ${userId}`],
        ["has old-plan slots", sql`select count(*)::int as n from slots where owner_id = ${userId}`],
        ["appears in someone's income", sql`select count(*)::int as n from np_ledger where counterparty_id = ${userId}`],
      ];
      for (const [why, q] of blockers) if ((await count(q)) > 0) throw new Error(`This account ${why}, so it cannot be deleted`);
      const [done] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.cryptoTransactions).where(and(eq(schema.cryptoTransactions.userId, userId), eq(schema.cryptoTransactions.status, "completed")));
      if (done.n > 0) throw new Error("This account has a completed payment, so it cannot be deleted");
      const [mem] = await tx.select().from(npMembers).where(eq(npMembers.userId, userId));
      if (mem && (mem.packageAmount > 0 || Number(mem.incomeBalance) > 0 || Number(mem.greenBalance) > 0)) throw new Error("This account holds a package or balance, so it cannot be deleted");

      await tx.execute(sql`delete from np_ledger where user_id = ${userId}`);
      await tx.execute(sql`delete from np_spins where user_id = ${userId}`);
      await tx.execute(sql`delete from np_team_legs where user_id = ${userId} or leg_id = ${userId}`);
      await tx.execute(sql`delete from np_members where user_id = ${userId}`);
      await tx.execute(sql`delete from support_tickets where user_id = ${userId}`);
      await tx.execute(sql`delete from transactions where user_id = ${userId}`);
      await tx.execute(sql`delete from crypto_transactions where user_id = ${userId}`);
      await tx.delete(users).where(eq(users.id, userId));
      return { name: u.name, email: u.email };
    });
    return { before: snap, after: null, message: "Account deleted" };
  });
}
