/**
 * Concurrency / money-conservation test against a real Postgres. Skipped unless
 * NP_TEST_DATABASE_URL points at a scratch database (see engine.test.ts).
 * Everything here fires in parallel and then checks that no money was created,
 * lost or paid twice.
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.NP_TEST_DATABASE_URL;
if (url) process.env.JWT_SECRET ??= "integration-test-secret-integration-test";
after(async () => {
  const g = globalThis as unknown as { __mlmPool?: { end(): Promise<void> }; __mlmReadPool?: { end(): Promise<void> } };
  await Promise.allSettled([g.__mlmPool?.end(), g.__mlmReadPool?.end()]);
});

test("parallel activations, spins, withdrawals and cron runs stay consistent", { skip: !url }, async () => {
  process.env.DATABASE_URL = url;
  const { db, schema } = await import("@/db");
  const { eq, sql } = await import("drizzle-orm");
  const eng = await import("./engine");
  const wd = await import("./withdraw");
  const rew = await import("./rewards");
  const pool = await import("./pool");
  const { capLimit, DEFAULT_SETTINGS } = await import("./rules");
  const { npMembers, npLedger, npSettings, npSpins, npTeamLegs, users } = schema;

  await db.execute(sql`truncate np_ledger, np_spins, np_packages, np_members, np_settings, np_team_legs, np_withdrawals, np_pool restart identity`);
  await db.insert(npSettings).values({ id: 1, enabled: true });

  const mk = async (name: string, sponsorId: string | null) => {
    const [u] = await db
      .insert(users)
      .values({ email: `${name}-${Date.now()}-${Math.random()}@t.io`, passwordHash: "x", name, sponsorId, referralCode: `T${Math.random().toString(36).slice(2, 10)}` })
      .returning({ id: users.id });
    return u.id;
  };
  // a chain A <- B <- C <- D <- E <- F, plus two more children under A
  const ids: string[] = [];
  let prev: string | null = null;
  for (const n of ["A", "B", "C", "D", "E", "F"]) { prev = await mk(n, prev); ids.push(prev); }
  ids.push(await mk("G", ids[0]), await mk("H", ids[0]));
  const MON = new Date("2026-12-28T10:00:00+05:30");
  const NEXT_MON = new Date("2027-01-04T10:00:00+05:30");

  // 1. everyone buys at once (each twice, to exercise top-ups too)
  await Promise.all(ids.flatMap((id) => [eng.activatePackage(id, 1000, MON), eng.activatePackage(id, 1000, MON)]));
  const [{ pk }] = (await db.execute(sql`select count(*)::int as pk from np_packages`)).rows as { pk: number }[];
  assert.equal(pk, ids.length * 2);
  // every direct income exists exactly once per package that has a sponsor with a package
  const directs = await db.select().from(npLedger).where(eq(npLedger.type, "direct_income"));
  assert.equal(new Set(directs.map((d) => d.idempotencyKey)).size, directs.length, "no duplicate direct income");
  // A's biggest leg is B (B..F), the others are G and H
  const aLegs = await db.select().from(npTeamLegs).where(eq(npTeamLegs.userId, ids[0]));
  const legMap = Object.fromEntries(aLegs.map((l) => [l.legId, Number(l.amount)]));
  assert.equal(legMap[ids[1]], 5 * 2000 > 0 ? 10000 : 0, "A's B-leg = 5 members x 2 x $1,000");
  assert.equal(legMap[ids[6]], 2000);

  // 2. each member hammers the spin button 8 times at once -> exactly one spin each
  await Promise.all(ids.flatMap((id) => Array.from({ length: 8 }, () => eng.claimSpin(id, MON).catch((e) => e))));
  const spins = await db.select().from(npSpins);
  assert.equal(spins.length, ids.length, "one spin per member per day");
  const spinRows = await db.select().from(npLedger).where(eq(npLedger.type, "spin_roi"));
  assert.equal(spinRows.length, ids.length);

  // 3. release Monday money from four workers at once -> released once
  const rel = await Promise.all([1, 2, 3, 4].map(() => eng.releaseDueIncome(NEXT_MON)));
  const rows = rel.reduce((s, r) => s + r.rows, 0);
  const [{ pendingLeft }] = (await db.execute(sql`select count(*)::int as "pendingLeft" from np_ledger where released_at is null`)).rows as { pendingLeft: number }[];
  assert.equal(pendingLeft, 0);
  assert.ok(rows > 0);

  // 4. withdrawals: 10 parallel requests of $10 against the balance of one member
  const A = ids[0];
  const [a0] = await db.select().from(npMembers).where(eq(npMembers.userId, A));
  const balance = Number(a0.incomeBalance);
  assert.ok(balance >= 30, `A should have some balance, has ${balance}`);
  const res = await Promise.allSettled(Array.from({ length: 10 }, () => wd.requestWithdrawal(A, 10, "enc-wallet", NEXT_MON)));
  const okCount = res.filter((r) => r.status === "fulfilled").length;
  assert.equal(okCount, Math.min(10, Math.floor(balance / 10)), "never withdraw more than the balance");
  const [a1] = await db.select().from(npMembers).where(eq(npMembers.userId, A));
  assert.ok(Number(a1.incomeBalance) >= 0);
  assert.ok(Math.abs(Number(a1.incomeBalance) - (balance - okCount * 10)) < 1e-6);

  // 5. approve the same withdrawal from three admins at once -> Green Wallet / pool credited once
  const wds = await db.select().from(schema.npWithdrawals);
  const target = wds[0];
  const ap = await Promise.allSettled([1, 2, 3].map(() => wd.approveWithdrawal(target.id)));
  assert.equal(ap.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(Number((await db.select().from(npMembers).where(eq(npMembers.userId, A)))[0].greenBalance), Number(target.greenAmount));
  // reject-vs-approve race on another withdrawal: exactly one wins
  const t2 = wds[1];
  const race = await Promise.allSettled([wd.approveWithdrawal(t2.id), wd.rejectWithdrawal(t2.id, "test")]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);

  // 6. Green Wallet top-up spent five times at once
  await db.update(npMembers).set({ greenBalance: "30.000000" }).where(eq(npMembers.userId, ids[2]));
  const before = await db.select().from(npMembers).where(eq(npMembers.userId, ids[2]));
  const gw = await Promise.allSettled(Array.from({ length: 5 }, () => wd.upgradeWithGreenWallet(ids[2], 20)));
  assert.equal(gw.filter((r) => r.status === "fulfilled").length, 1, "only one $20 fits in $30");
  const after1 = await db.select().from(npMembers).where(eq(npMembers.userId, ids[2]));
  assert.equal(after1[0].packageAmount, before[0].packageAmount + 20);
  assert.ok(Number(after1[0].greenBalance) >= 0);
  await assert.rejects(wd.upgradeWithGreenWallet(ids[2], -5));
  await assert.rejects(wd.upgradeWithGreenWallet(ids[2], 0));

  // 7. salary / royalty / pool run by three workers at once -> one credit per member
  await db.update(npMembers).set({ rewardStep: 6, poolEligible: true }).where(eq(npMembers.userId, ids[3]));
  const sal = await Promise.all([1, 2, 3].map(() => rew.accrueSalary(MON)));
  // A reached step 1 on real business and D was set to step 6: two members, each paid once
  assert.equal(sal.reduce((s, r) => s + r.members, 0), 2);
  const roy = await Promise.all([1, 2, 3].map(() => rew.accrueRoyalty(NEXT_MON)));
  assert.equal(roy.reduce((s, r) => s + r.members, 0), 1);
  await db.insert(schema.npPool).values({ id: 1, balance: "100" }).onConflictDoUpdate({ target: schema.npPool.id, set: { balance: "100" } });
  await Promise.all([1, 2, 3].map(() => pool.distributePool(NEXT_MON)));
  const poolRows = await db.select().from(npLedger).where(eq(npLedger.type, "pool"));
  const [{ eligible }] = (await db.execute(sql`select count(*)::int as eligible from np_members where pool_eligible and package_amount > 0`)).rows as { eligible: number }[];
  assert.equal(poolRows.length, eligible, "pool paid once per member per day, not once per worker");

  // 8. conservation: balances match the ledger, and nobody is over their limit
  for (const id of ids) {
    const [m] = await db.select().from(npMembers).where(eq(npMembers.userId, id));
    const led = await db.select().from(npLedger).where(eq(npLedger.userId, id));
    const income = led
      .filter((l) => l.releasedAt && l.type !== "withdrawal_green" && l.type !== "withdrawal_pool")
      .reduce((s, l) => s + Number(l.amount), 0);
    assert.ok(Math.abs(income - Number(m.incomeBalance)) < 1e-4, `income balance matches ledger for ${id}: ${income} vs ${m.incomeBalance}`);
    const capped = led.filter((l) => !["bonanza", "withdrawal", "withdrawal_green", "withdrawal_pool", "adjustment"].includes(l.type)).reduce((s, l) => s + Number(l.amount), 0);
    assert.ok(Math.abs(capped - Number(m.earned)) < 1e-4, `earned matches ledger for ${id}`);
    assert.ok(Number(m.earned) <= capLimit(m.packageAmount, m.isWorking, DEFAULT_SETTINGS) + 1e-6, "never above the 2x / 5x limit");
    assert.ok(Number(m.incomeBalance) >= -1e-6 && Number(m.greenBalance) >= -1e-6, "no negative balances");
  }
  const [{ dupKeys }] = (await db.execute(sql`select count(*)::int as "dupKeys" from (select idempotency_key from np_ledger group by 1 having count(*) > 1) t`)).rows as { dupKeys: number }[];
  assert.equal(dupKeys, 0);
});
