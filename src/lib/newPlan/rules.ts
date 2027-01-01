/**
 * New income plan — pure rules. No database access here, so every rule can be
 * unit-tested (rules.test.ts) and reused by the engine, the admin preview and
 * the member dashboard. All values default to the owner's decisions in
 * docs/new-plan-spec.md and are overridable from np_settings / np_*_tiers.
 */

export type PlanSettings = {
  capNonWorking: number; // 2
  capWorking: number; // 5
  directPercent: number; // 5
  spinBasePercent: number; // 0.50
  spinMaxPercent: number; // 1.00
  spinBonusProbability: number; // 0.10
  minWithdraw: number; // 10
  withdrawStep: number; // 10
  greenWalletPercent: number; // 10
  poolPercent: number; // 10
  maxLegPercent: number; // 60 (biggest leg counts for at most this share)
  timezone: string; // day boundaries for weekdays / closing
  minPackage: number; // purchase limits (checked when a package is bought)
  packageStep: number;
  maxPackage: number;
};

export const DEFAULT_SETTINGS: PlanSettings = {
  capNonWorking: 2,
  capWorking: 5,
  directPercent: 5,
  spinBasePercent: 0.5,
  spinMaxPercent: 1.0,
  spinBonusProbability: 0.1,
  minWithdraw: 10,
  withdrawStep: 10,
  greenWalletPercent: 10,
  poolPercent: 10,
  maxLegPercent: 60,
  timezone: "Asia/Kolkata",
  minPackage: 100,
  packageStep: 100,
  maxPackage: 100_000,
};

/** ROI to ROI: share of a downline's credited spin, level 1..15. */
export const DEFAULT_LEVEL_PERCENTS = [10, 10, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 0.5, 0.5, 0.5];

export type RewardTier = {
  step: number;
  teamBusiness: number;
  reward: number;
  salaryPerDay: number;
  royaltyPerWeek: number;
};

export const DEFAULT_REWARD_TIERS: RewardTier[] = [
  { step: 1, teamBusiness: 5_000, reward: 250, salaryPerDay: 2.5, royaltyPerWeek: 0 },
  { step: 2, teamBusiness: 15_000, reward: 750, salaryPerDay: 7.5, royaltyPerWeek: 0 },
  { step: 3, teamBusiness: 30_000, reward: 1_500, salaryPerDay: 15, royaltyPerWeek: 0 },
  { step: 4, teamBusiness: 75_000, reward: 3_750, salaryPerDay: 35, royaltyPerWeek: 0 },
  { step: 5, teamBusiness: 150_000, reward: 12_500, salaryPerDay: 125, royaltyPerWeek: 0 },
  { step: 6, teamBusiness: 300_000, reward: 25_000, salaryPerDay: 125, royaltyPerWeek: 250 },
  { step: 7, teamBusiness: 500_000, reward: 40_000, salaryPerDay: 125, royaltyPerWeek: 400 },
  { step: 8, teamBusiness: 750_000, reward: 50_000, salaryPerDay: 125, royaltyPerWeek: 500 },
  { step: 9, teamBusiness: 1_000_000, reward: 75_000, salaryPerDay: 125, royaltyPerWeek: 750 },
];

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/* ------------------------------------------------------------------ cap */

/** Most a member can ever earn: package x 2, or x 5 once working (permanent). */
export function capLimit(packageAmount: number, isWorking: boolean, s: PlanSettings = DEFAULT_SETTINGS): number {
  return packageAmount * (isWorking ? s.capWorking : s.capNonWorking);
}

/**
 * Every income except Bonanza passes through here. What does not fit under the
 * cap is cut (a reward bigger than the room left is truncated).
 */
export function creditWithCap(amount: number, earnedSoFar: number, cap: number): { credited: number; cut: number } {
  const headroom = Math.max(0, cap - earnedSoFar);
  const credited = round6(Math.min(Math.max(0, amount), headroom));
  return { credited, cut: round6(Math.max(0, amount) - credited) };
}

/* ------------------------------------------------------------------ spin */

/**
 * One draw. ~90% of spins are exactly the base rate; the rest ("bonus") land
 * uniformly between base and max, to 2 decimal places of a percent.
 * `rand` must return [0,1): pass a CSPRNG-backed function in production.
 */
export function rollSpin(rand: () => number, s: PlanSettings = DEFAULT_SETTINGS): { percent: number; bonus: boolean } {
  if (rand() < s.spinBonusProbability) {
    const raw = s.spinBasePercent + rand() * (s.spinMaxPercent - s.spinBasePercent);
    const percent = Math.min(s.spinMaxPercent, Math.max(s.spinBasePercent, Math.round(raw * 100) / 100));
    return { percent, bonus: percent > s.spinBasePercent };
  }
  return { percent: s.spinBasePercent, bonus: false };
}

export const spinAmount = (packageAmount: number, percent: number) => round6((packageAmount * percent) / 100);

/* ------------------------------------------------------------------ calendar */

/** Local calendar date key (YYYY-MM-DD) in the plan timezone. */
export function dateKey(d: Date, tz: string = DEFAULT_SETTINGS.timezone): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** 0 = Sunday ... 6 = Saturday, in the plan timezone. */
export function weekdayIndex(d: Date, tz: string = DEFAULT_SETTINGS.timezone): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(d);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name);
}

/** Monday to Friday. Nothing is earned or credited on Saturday or Sunday. */
export function isEarningDay(d: Date, tz: string = DEFAULT_SETTINGS.timezone): boolean {
  const w = weekdayIndex(d, tz);
  return w >= 1 && w <= 5;
}

/** Milliseconds the zone is ahead of UTC at this instant. */
function tzOffsetMs(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(d.getTime() / 1000) * 1000;
}

/** Spins are only possible between these local hours (plan timezone), Monday to Friday: 6:00 AM up to 6:00 PM. */
export const SPIN_OPEN_HOUR = 6;
export const SPIN_CLOSE_HOUR = 18;

/** Local hour of day as a fraction (06:30 = 6.5) in the plan timezone. */
export function localHour(d: Date, tz: string = DEFAULT_SETTINGS.timezone): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(d);
  return Number(parts.find((p) => p.type === "hour")!.value) + Number(parts.find((p) => p.type === "minute")!.value) / 60;
}

/** Where we are in the spin day: weekend, before the window, inside it, or after it. */
export function spinPhase(d: Date, tz: string = DEFAULT_SETTINGS.timezone): "weekend" | "before" | "open" | "after" {
  if (!isEarningDay(d, tz)) return "weekend";
  const h = localHour(d, tz);
  return h < SPIN_OPEN_HOUR ? "before" : h >= SPIN_CLOSE_HOUR ? "after" : "open";
}

/** True only inside the daily spin window on a weekday. */
export const isSpinOpen = (d: Date, tz: string = DEFAULT_SETTINGS.timezone) => spinPhase(d, tz) === "open";

/** The instant the spin window opens on the local calendar day `key` (YYYY-MM-DD). */
function openingOn(key: string, tz: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, SPIN_OPEN_HOUR));
  return new Date(guess.getTime() - tzOffsetMs(guess, tz));
}

/**
 * The next moment a spin opens. Today at 6:00 AM if it is a weekday, not yet 6:00 AM and the member has not spun;
 * otherwise 6:00 AM on the next weekday.
 */
export function nextSpinInstant(now: Date, tz: string = DEFAULT_SETTINGS.timezone, spunToday = false): Date {
  const today = dateKey(now, tz);
  if (!spunToday && spinPhase(now, tz) === "before") return openingOn(today, tz);
  let key = today;
  for (let i = 0; i < 8; i++) {
    key = addDays(key, 1);
    const at = openingOn(key, tz);
    if (isEarningDay(new Date(at.getTime() + 60 * 60 * 1000), tz)) return at;
  }
  return new Date(now.getTime() + 24 * 60 * 60 * 1000);
}

const addDays = (key: string, n: number) => {
  const [y, m, dd] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, dd + n));
  return t.toISOString().slice(0, 10);
};

/**
 * The Monday on which something earned/requested at `d` is paid. Items made
 * Monday to Saturday close on that week's Saturday and pay the Monday after.
 * Sunday items close the following Saturday (weekend rule: next closing).
 */
export function payoutDateKey(d: Date, tz: string = DEFAULT_SETTINGS.timezone): string {
  const key = dateKey(d, tz);
  const w = weekdayIndex(d, tz);
  // days until the coming Monday (strictly after the closing Saturday)
  const toMonday = w === 0 ? 1 : 8 - w;
  // Sunday: its closing is next Saturday, so the payout is the Monday after that
  return addDays(key, w === 0 ? 8 : toMonday);
}

/* ------------------------------------------------------------------ team business */

/**
 * 60:40 rule. The biggest leg counts for at most `maxLegPercent` (60%) of the
 * counted total, i.e. at most 1.5 x the other legs together. Returns the
 * counted business.
 */
export function countedTeamBusiness(legs: number[], s: PlanSettings = DEFAULT_SETTINGS): number {
  const clean = legs.filter((n) => n > 0).sort((a, b) => b - a);
  if (clean.length === 0) return 0;
  const [biggest, ...rest] = clean;
  const others = rest.reduce((a, b) => a + b, 0);
  const factor = s.maxLegPercent / (100 - s.maxLegPercent); // 60/40 = 1.5
  return round6(Math.min(biggest, others * factor) + others);
}

/** Highest reward step whose TOTAL team business has been reached (cumulative). */
export function rewardStepReached(counted: number, tiers: RewardTier[] = DEFAULT_REWARD_TIERS): number {
  let step = 0;
  for (const t of [...tiers].sort((a, b) => a.step - b.step)) if (counted >= t.teamBusiness) step = t.step;
  return step;
}

/* ------------------------------------------------------------------ withdrawal */

export function validateWithdrawal(amount: number, s: PlanSettings = DEFAULT_SETTINGS): string | null {
  if (!Number.isFinite(amount) || amount < s.minWithdraw) return `Minimum withdrawal is ${s.minWithdraw}`;
  if (amount % s.withdrawStep !== 0) return `Withdraw in multiples of ${s.withdrawStep}`;
  return null;
}

/** 20% deduction: 10% to the Green Wallet and 10% to the pool; the rest is paid out. */
export function withdrawalSplit(amount: number, s: PlanSettings = DEFAULT_SETTINGS) {
  const green = round6((amount * s.greenWalletPercent) / 100);
  const pool = round6((amount * s.poolPercent) / 100);
  return { green, pool, net: round6(amount - green - pool) };
}

/** Monday (YYYY-MM-DD) of the week containing `d`, in the plan timezone. */
export function mondayKey(d: Date, tz: string = DEFAULT_SETTINGS.timezone): string {
  const w = weekdayIndex(d, tz);
  return addDays(dateKey(d, tz), -((w + 6) % 7));
}

/** Monday of the last fully finished week. Royalty for that week is paid on this run. */
export function lastCompletedWeekKey(d: Date, tz: string = DEFAULT_SETTINGS.timezone): string {
  return addDays(mondayKey(d, tz), -7);
}
