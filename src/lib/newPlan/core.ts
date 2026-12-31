import { randomInt } from "node:crypto";
import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DB } from "@/db";
import {
  DEFAULT_LEVEL_PERCENTS,
  DEFAULT_REWARD_TIERS,
  DEFAULT_SETTINGS,
  capLimit,
  creditWithCap,
  type PlanSettings,
  type RewardTier,
} from "./rules";

const { users, npSettings, npLevelTiers, npRewardTiers, npMembers, npLedger } = schema;

export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type NpTxType = (typeof schema.npTxType.enumValues)[number];

export type PlanConfig = {
  enabled: boolean;
  settings: PlanSettings;
  levelPercents: number[];
  rewardTiers: RewardTier[];
};

/** Settings row, level tiers and reward tiers. Empty tables fall back to the owner's defaults. */
export async function loadConfig(tx: Tx | DB = db): Promise<PlanConfig> {
  const [row] = await tx.select().from(npSettings).where(eq(npSettings.id, 1));
  const levels = await tx.select().from(npLevelTiers).orderBy(asc(npLevelTiers.level));
  const rewards = await tx.select().from(npRewardTiers).orderBy(asc(npRewardTiers.step));
  const settings: PlanSettings = row
    ? {
        capNonWorking: row.capNonWorking,
        capWorking: row.capWorking,
        directPercent: Number(row.directPercent),
        spinBasePercent: Number(row.spinBasePercent),
        spinMaxPercent: Number(row.spinMaxPercent),
        spinBonusProbability: Number(row.spinBonusProbability),
        minWithdraw: row.minWithdraw,
        withdrawStep: row.withdrawStep,
        greenWalletPercent: Number(row.greenWalletPercent),
        poolPercent: Number(row.poolPercent),
        maxLegPercent: row.maxLegPercent,
        timezone: row.timezone,
        minPackage: row.minPackage,
        packageStep: row.packageStep,
        maxPackage: row.maxPackage,
      }
    : DEFAULT_SETTINGS;
  return {
    enabled: row?.enabled ?? false,
    settings,
    levelPercents: levels.length ? levels.map((l) => Number(l.percent)) : DEFAULT_LEVEL_PERCENTS,
    rewardTiers: rewards.length
      ? rewards.map((r) => ({
          step: r.step,
          teamBusiness: r.teamBusiness,
          reward: r.reward,
          salaryPerDay: Number(r.salaryPerDay),
          royaltyPerWeek: Number(r.royaltyPerWeek),
        }))
      : DEFAULT_REWARD_TIERS,
  };
}

/** CSPRNG draw in [0,1). The result is decided on the server, never by the client. */
export const secureRandom = () => randomInt(0, 2 ** 32) / 2 ** 32;

export type CreditResult = { credited: number; cut: number; duplicate: boolean };

/**
 * Every income goes through here. It (1) is idempotent on `key`, (2) locks the
 * member, (3) applies the 2x / 5x cap (all income except Bonanza), (4) writes
 * the ledger row, and (5) either adds to the withdrawable income balance now or
 * leaves it pending until `releaseOn` (Monday payouts).
 */
export async function creditIncome(
  tx: Tx,
  cfg: PlanConfig,
  userId: string,
  type: NpTxType,
  amount: number,
  o: { key: string; counterpartyId?: string; level?: number; note?: string; releaseOn?: string | null },
): Promise<CreditResult> {
  const none: CreditResult = { credited: 0, cut: 0, duplicate: false };
  if (!(amount > 0)) return none;

  const [u] = await tx.select({ frozen: users.frozen }).from(users).where(eq(users.id, userId));
  if (!u || u.frozen) return none;
  const [m] = await tx.select().from(npMembers).where(eq(npMembers.userId, userId)).for("update");
  if (!m || m.packageAmount <= 0) return none; // no package, no income

  // Checked only after the member is locked: two workers racing on the same key queue up here, and the
  // second one then sees the first one's row instead of crashing on the unique index.
  const [dup] = await tx.select({ id: npLedger.id }).from(npLedger).where(eq(npLedger.idempotencyKey, o.key));
  if (dup) return { ...none, duplicate: true };

  const capped = type !== "bonanza"; // Bonanza is outside the cap
  let credited = amount;
  let cut = 0;
  if (capped) {
    ({ credited, cut } = creditWithCap(amount, Number(m.earned), capLimit(m.packageAmount, m.isWorking, cfg.settings)));
  }
  const immediate = !o.releaseOn;

  await tx.insert(npLedger).values({
    userId,
    type,
    amount: credited.toFixed(6),
    cut: cut.toFixed(6),
    counterpartyId: o.counterpartyId ?? null,
    level: o.level ?? null,
    note: o.note ?? null,
    releaseOn: o.releaseOn ?? null,
    releasedAt: immediate ? new Date() : null,
    idempotencyKey: o.key,
  });
  await tx
    .update(npMembers)
    .set({
      earned: capped ? sql`${npMembers.earned} + ${credited.toFixed(6)}` : npMembers.earned,
      incomeBalance: immediate ? sql`${npMembers.incomeBalance} + ${credited.toFixed(6)}` : npMembers.incomeBalance,
    })
    .where(eq(npMembers.userId, userId));
  return { credited, cut, duplicate: false };
}

