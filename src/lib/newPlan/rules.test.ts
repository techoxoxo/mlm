import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LEVEL_PERCENTS,
  capLimit,
  countedTeamBusiness,
  creditWithCap,
  isEarningDay,
  payoutDateKey,
  rewardStepReached,
  rollSpin,
  spinAmount,
  validateWithdrawal,
  withdrawalSplit,
} from "./rules";

const TZ = "Asia/Kolkata";
const at = (iso: string) => new Date(iso + "+05:30");

test("cap is 2x, or 5x once working", () => {
  assert.equal(capLimit(1000, false), 2000);
  assert.equal(capLimit(1000, true), 5000);
});

test("a reward bigger than the room left is truncated (Ravi: $1,800 earned of $2,000)", () => {
  assert.deepEqual(creditWithCap(250, 1800, 2000), { credited: 200, cut: 50 });
  assert.deepEqual(creditWithCap(10, 2000, 2000), { credited: 0, cut: 10 });
  assert.deepEqual(creditWithCap(10, 100, 2000), { credited: 10, cut: 0 });
});

test("spin: ~90% exactly 0.50%, bonus between 0.50 and 1.00", () => {
  let seq = [0.5];
  assert.deepEqual(rollSpin(() => seq.shift() ?? 0), { percent: 0.5, bonus: false });
  seq = [0.05, 1]; // bonus draw, top of range
  assert.equal(rollSpin(() => seq.shift() ?? 0).percent, 1);
  let n = 0, bonus = 0, min = 9, max = 0;
  for (let i = 0; i < 200_000; i++) {
    const r = rollSpin(Math.random);
    n++; if (r.bonus) bonus++;
    min = Math.min(min, r.percent); max = Math.max(max, r.percent);
  }
  assert.ok(min >= 0.5 && max <= 1.0);
  assert.ok(Math.abs(bonus / n - 0.1) < 0.01, `bonus share ${bonus / n}`);
});

test("spin amount: $1,000 package, usual spin = $5", () => {
  assert.equal(spinAmount(1000, 0.5), 5);
});

test("no income on Saturday or Sunday", () => {
  assert.equal(isEarningDay(at("2026-12-28T10:00:00"), TZ), true); // Monday
  assert.equal(isEarningDay(at("2026-01-02T10:00:00"), TZ), true); // Friday
  assert.equal(isEarningDay(at("2026-12-26T10:00:00"), TZ), false); // Saturday
  assert.equal(isEarningDay(at("2026-12-27T10:00:00"), TZ), false); // Sunday
});

test("closing Saturday, paid Monday; Sunday goes to the next closing", () => {
  assert.equal(payoutDateKey(at("2026-12-28T10:00:00"), TZ), "2027-01-04"); // Mon -> next Mon
  assert.equal(payoutDateKey(at("2026-12-30T10:00:00"), TZ), "2027-01-04"); // Wed
  assert.equal(payoutDateKey(at("2026-12-26T10:00:00"), TZ), "2026-12-28"); // Sat -> Mon
  assert.equal(payoutDateKey(at("2026-12-27T10:00:00"), TZ), "2027-01-04"); // Sun -> next closing
});

test("60:40 rule", () => {
  assert.equal(countedTeamBusiness([60_000, 25_000, 15_000]), 100_000); // exactly 60:40
  assert.equal(countedTeamBusiness([80_000, 20_000]), 50_000); // 30k + 20k
  assert.equal(countedTeamBusiness([80_000, 25_000, 15_000]), 100_000); // A capped at 60k
  assert.equal(countedTeamBusiness([50_000]), 0); // one leg alone counts nothing
  assert.equal(countedTeamBusiness([]), 0);
});

test("reward steps are cumulative", () => {
  assert.equal(rewardStepReached(4_999), 0);
  assert.equal(rewardStepReached(42_000), 3); // Priya
  assert.equal(rewardStepReached(75_000), 4);
  assert.equal(rewardStepReached(1_000_000), 9);
});

test("withdrawal: $100 -> $80 net, $10 Green Wallet, $10 pool", () => {
  assert.deepEqual(withdrawalSplit(100), { green: 10, pool: 10, net: 80 });
  assert.equal(validateWithdrawal(10), null);
  assert.ok(validateWithdrawal(5));
  assert.ok(validateWithdrawal(25));
});

test("level percents are the 15 agreed tiers", () => {
  assert.equal(DEFAULT_LEVEL_PERCENTS.length, 15);
  assert.deepEqual(DEFAULT_LEVEL_PERCENTS.slice(0, 4), [10, 10, 5, 5]);
});
