import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { withTxRetry } from "../distribution";
import { creditIncome, loadConfig, type PlanConfig, type Tx } from "./core";
import { countedTeamBusiness, dateKey, isEarningDay, lastCompletedWeekKey, payoutDateKey, rewardStepReached } from "./rules";
import { loadLegs } from "./team";

const { users, npMembers } = schema;

/**
 * Re-checks a member's reward step from their legs (60:40, cumulative). Each
 * newly reached step pays its one-time reward through the cap. Reaching step 1
 * also qualifies the member for the pool.
 */
export async function evaluateRewardsTx(tx: Tx, cfg: PlanConfig, userId: string) {
  const [m] = await tx.select().from(npMembers).where(eq(npMembers.userId, userId)).for("update");
  if (!m || m.packageAmount <= 0) return { steps: [] as number[], credited: 0 };

  const counted = countedTeamBusiness(await loadLegs(tx, userId), cfg.settings);
  const reached = rewardStepReached(counted, cfg.rewardTiers);
  if (reached <= m.rewardStep) return { steps: [], credited: 0 };

  const steps: number[] = [];
  let credited = 0;
  for (let step = m.rewardStep + 1; step <= reached; step++) {
    const tier = cfg.rewardTiers.find((t) => t.step === step);
    if (!tier) continue;
    const r = await creditIncome(tx, cfg, userId, "reward", tier.reward, {
      key: `np_reward:${userId}:${step}`,
      note: `Reward ${step} (team business ${tier.teamBusiness})`,
    });
    credited += r.credited;
    steps.push(step);
  }
  await tx
    .update(npMembers)
    .set({ rewardStep: reached, ...(m.rewardStep === 0 ? { poolEligible: true } : {}) })
    .where(eq(npMembers.userId, userId));
  return { steps, credited };
}

async function eligibleForIncome(tx: Tx | typeof db, minStep: number) {
  return tx
    .select({ userId: npMembers.userId, rewardStep: npMembers.rewardStep })
    .from(npMembers)
    .innerJoin(users, eq(users.id, npMembers.userId))
    .where(and(gt(npMembers.rewardStep, minStep - 1), gt(npMembers.packageAmount, 0), eq(npMembers.salaryPaused, false), eq(users.frozen, false)));
}

/**
 * Daily salary, Monday to Friday only. The member's current step decides the
 * amount ($125 a day from step 5 on). It is held and paid the Monday after the
 * week closes. One credit per member per day (idempotent), so the job can be
 * re-run safely.
 */
export async function accrueSalary(now = new Date()) {
  const cfg = await loadConfig();
  const tz = cfg.settings.timezone;
  if (!cfg.enabled || !isEarningDay(now, tz)) return { members: 0, paid: 0 };
  const day = dateKey(now, tz);
  const releaseOn = payoutDateKey(now, tz);
  let members = 0;
  let paid = 0;
  for (const m of await eligibleForIncome(db, 1)) {
    const tier = cfg.rewardTiers.find((t) => t.step === m.rewardStep);
    if (!tier || tier.salaryPerDay <= 0) continue;
    const r = await withTxRetry(() =>
      db.transaction((tx) =>
        creditIncome(tx, cfg, m.userId, "salary", tier.salaryPerDay, { key: `np_salary:${m.userId}:${day}`, note: `Salary for ${day}`, releaseOn }),
      ),
    );
    if (r.credited > 0) { members++; paid += r.credited; }
  }
  return { members, paid };
}

/**
 * Weekly royalty from step 6, for the last finished week. Paid straight to the
 * income balance, because it runs on the Monday payout. Safe to re-run: one
 * credit per member per week.
 */
export async function accrueRoyalty(now = new Date()) {
  const cfg = await loadConfig();
  if (!cfg.enabled) return { members: 0, paid: 0 };
  const week = lastCompletedWeekKey(now, cfg.settings.timezone);
  let members = 0;
  let paid = 0;
  for (const m of await eligibleForIncome(db, 6)) {
    const tier = cfg.rewardTiers.find((t) => t.step === m.rewardStep);
    if (!tier || tier.royaltyPerWeek <= 0) continue;
    const r = await withTxRetry(() =>
      db.transaction((tx) =>
        creditIncome(tx, cfg, m.userId, "royalty", tier.royaltyPerWeek, { key: `np_royalty:${m.userId}:${week}`, note: `Royalty for week of ${week}` }),
      ),
    );
    if (r.credited > 0) { members++; paid += r.credited; }
  }
  return { members, paid };
}

