/**
 * Integration test against a real Postgres. Skipped unless NP_TEST_DATABASE_URL
 * points at a scratch database that has the migrations applied:
 *   createdb mlm_np_test && DATABASE_URL=postgres://localhost/mlm_np_test npm run db:migrate
 *   NP_TEST_DATABASE_URL=postgres://localhost/mlm_np_test npm run test:plan
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.NP_TEST_DATABASE_URL;
if (url) process.env.JWT_SECRET ??= "integration-test-secret-integration-test";
after(async () => {
  const g = globalThis as unknown as { __mlmPool?: { end(): Promise<void> }; __mlmReadPool?: { end(): Promise<void> } };
  await Promise.allSettled([g.__mlmPool?.end(), g.__mlmReadPool?.end()]);
});

test("new plan engine (integration)", { skip: !url }, async () => {
  process.env.DATABASE_URL = url;
  const { db, schema } = await import("@/db");
  const { eq, sql } = await import("drizzle-orm");
  const eng = await import("./engine");
  const { npMembers, npLedger, npSettings, users } = schema;

  await db.execute(sql`truncate np_ledger, np_spins, np_packages, np_members, np_settings, np_team_legs, np_withdrawals, np_pool restart identity`);
  await db.insert(npSettings).values({ id: 1, enabled: true });

  const mk = async (name: string, sponsorId: string | null) => {
    const [u] = await db
      .insert(users)
      .values({ email: `${name}-${Date.now()}-${Math.random()}@t.io`, passwordHash: "x", name, sponsorId, referralCode: `T${Math.random().toString(36).slice(2, 10)}` })
      .returning({ id: users.id });
    return u.id;
  };
  const A = await mk("A", null), B = await mk("B", A), C = await mk("C", B);
  const bal = async (id: string) => {
    const [m] = await db.select().from(npMembers).where(eq(npMembers.userId, id));
    return { earned: Number(m.earned), income: Number(m.incomeBalance), working: m.isWorking };
  };
  const MON = new Date("2026-12-28T10:00:00+05:30"), SAT = new Date("2026-12-26T10:00:00+05:30"), NEXT_MON = new Date("2027-01-04T10:00:00+05:30");

  await eng.activatePackage(A, 1000, MON);
  assert.deepEqual(await bal(A), { earned: 0, income: 0, working: false });

  const r = await eng.activatePackage(B, 1000, MON);
  assert.equal(r.directCredited, 50);
  assert.equal(r.directPayoutOn, "2027-01-04");
  assert.deepEqual(await bal(A), { earned: 50, income: 0, working: true }); // pending until Monday

  assert.equal((await eng.releaseDueIncome(MON)).rows, 0); // not due yet
  assert.equal((await eng.releaseDueIncome(NEXT_MON)).total, 50);
  assert.equal((await eng.releaseDueIncome(NEXT_MON)).rows, 0); // released once only
  assert.equal((await bal(A)).income, 50);

  await eng.activatePackage(C, 1000, MON);

  await assert.rejects(eng.claimSpin(B, SAT), /Saturday and Sunday/);
  const s1 = await eng.claimSpin(B, MON, () => 0.5);
  assert.equal(s1.credited, 5);
  assert.equal(s1.levelPaid, 0.5); // A is level 1 (10% of 5)
  const s1b = await eng.claimSpin(B, MON, () => 0.5);
  assert.equal(s1b.alreadyClaimed, true);
  assert.equal((await bal(B)).earned, 55); // $5 own spin + $50 direct from C (pending until Monday, but already counts toward the cap)

  const s2 = await eng.claimSpin(C, MON, () => 0.5);
  assert.equal(s2.credited, 5);
  assert.equal(s2.levelPaid, 1); // B level 1 = 0.5, A level 2 = 0.5

  // cap: A (working) cap 5000. Leave only 0.2 of room, then a 0.5 level income is cut.
  await db.update(npMembers).set({ earned: "4999.800000" }).where(eq(npMembers.userId, A));
  await eng.claimSpin(B, new Date("2026-12-29T10:00:00+05:30"), () => 0.5);
  const [cutRow] = await db.select().from(npLedger).where(eq(npLedger.userId, A)).orderBy(sql`created_at desc`).limit(1);
  assert.equal(Number(cutRow.amount), 0.2);
  assert.equal(Number(cutRow.cut), 0.3);
  assert.equal((await bal(A)).earned, 5000);

  // a member with no package earns nothing
  const D = await mk("D", A);
  assert.equal((await eng.getMemberOverview(D)), null);
  await db.update(users).set({ frozen: true }).where(eq(users.id, C));
  await assert.rejects(eng.claimSpin(C, new Date("2026-12-30T10:00:00+05:30")), /cannot spin/);
});

test("rewards, salary, royalty, withdrawal, pool (integration)", { skip: !url }, async () => {
  process.env.DATABASE_URL = url;
  const { db, schema } = await import("@/db");
  const { eq, sql } = await import("drizzle-orm");
  const eng = await import("./engine");
  const { accrueSalary, accrueRoyalty } = await import("./rewards");
  const w = await import("./withdraw");
  const { distributePool, creditBonanza } = await import("./pool");
  const { npMembers, npSettings, npWithdrawals, npPool, users } = schema;

  await db.execute(sql`truncate np_ledger, np_spins, np_packages, np_members, np_settings, np_team_legs, np_withdrawals, np_pool restart identity`);
  await db.insert(npSettings).values({ id: 1, enabled: true });
  const mk = async (name: string, sponsorId: string | null) => {
    const [u] = await db.insert(users).values({ email: `${name}-${Math.random()}@t.io`, passwordHash: "x", name, sponsorId, referralCode: `T${Math.random().toString(36).slice(2, 10)}` }).returning({ id: users.id });
    return u.id;
  };
  const mem = async (id: string) => {
    const [m] = await db.select().from(npMembers).where(eq(npMembers.userId, id));
    return { ...m, income: Number(m.incomeBalance), green: Number(m.greenBalance), earned: Number(m.earned) };
  };
  const MON = new Date("2026-12-28T10:00:00+05:30"), SAT = new Date("2026-12-26T10:00:00+05:30"), NEXT_MON = new Date("2027-01-04T10:00:00+05:30");

  const S = await mk("S", null), L1 = await mk("L1", S), L2 = await mk("L2", S);
  await eng.activatePackage(S, 1000, MON);
  await eng.activatePackage(L1, 3000, MON);
  assert.equal((await mem(S)).rewardStep, 0); // one leg alone counts nothing (60:40)
  await eng.activatePackage(L2, 2000, MON);
  let s = await mem(S);
  assert.equal(s.rewardStep, 1); // 3000 + 2000 = 5000, exactly 60:40
  assert.equal(s.poolEligible, true);
  assert.equal(s.isWorking, true);
  assert.equal(s.income, 250); // reward paid at once; direct income (150 + 100) is held until Monday
  assert.equal(s.earned, 500); // 250 direct + 250 reward, all counted toward the cap

  // salary: weekdays only, one credit per day, held until the next Monday
  assert.deepEqual(await accrueSalary(SAT), { members: 0, paid: 0 });
  assert.equal((await accrueSalary(MON)).paid, 2.5);
  assert.equal((await accrueSalary(MON)).paid, 0); // same day again: nothing
  assert.equal((await accrueRoyalty(MON)).paid, 0); // royalty starts at step 6

  const rel = await eng.releaseDueIncome(NEXT_MON);
  assert.equal(rel.total, 252.5 + 0); // 150 + 100 direct (+ 2.5 salary) released
  s = await mem(S);
  assert.equal(s.income, 502.5);

  // withdrawal: $100 -> $80 net, $10 Green Wallet, $10 pool
  await assert.rejects(w.requestWithdrawal(S, 15, "wallet-1", NEXT_MON), /multiples of 10/);
  await assert.rejects(w.requestWithdrawal(S, 5, "wallet-1", NEXT_MON), /Minimum/);
  await assert.rejects(w.requestWithdrawal(S, 100000, "wallet-1", NEXT_MON), /Not enough/);
  const req = await w.requestWithdrawal(S, 100, "wallet-1", NEXT_MON);
  assert.equal(Number(req.netAmount), 80);
  assert.equal((await mem(S)).income, 402.5);
  await w.approveWithdrawal(req.id);
  await assert.rejects(w.approveWithdrawal(req.id), /already approved/);
  s = await mem(S);
  assert.equal(s.green, 10);
  assert.equal(Number((await db.select().from(npPool))[0].balance), 10);
  await w.markWithdrawalPaid(req.id, "TX-TEST-0001");
  const req2 = await w.requestWithdrawal(S, 50, "wallet-1", NEXT_MON);
  await w.rejectWithdrawal(req2.id, "test");
  assert.equal((await mem(S)).income, 402.5); // refunded in full
  assert.equal((await db.select().from(npWithdrawals)).length, 2);

  // pool: S (reward 1), L1 and L2 (first package >= $1,000) share $10 equally
  const pd = await distributePool(NEXT_MON);
  assert.equal(pd.members, 3);
  assert.equal(pd.share, 3.33);
  assert.equal((await distributePool(NEXT_MON)).distributed, 0); // already shared today
  assert.equal(Number((await db.select().from(npPool))[0].balance), 0.01);

  // Green Wallet only buys a package top-up
  await w.upgradeWithGreenWallet(S, 10, NEXT_MON);
  s = await mem(S);
  assert.equal(s.packageAmount, 1010);
  assert.equal(s.green, 0);
  await assert.rejects(w.upgradeWithGreenWallet(S, 10, NEXT_MON), /Not enough Green/);

  // bonanza is outside the cap
  await db.update(npMembers).set({ earned: "5050" }).where(eq(npMembers.userId, S)); // at the 5x cap of 1010
  const b = await creditBonanza(S, 100, "launch", "c1");
  assert.equal(b.credited, 100);
  assert.equal((await mem(S)).earned, 5050);
});
