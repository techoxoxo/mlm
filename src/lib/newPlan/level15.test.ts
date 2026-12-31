/** Pool rule: opening Level 15 within 30 days of activation qualifies for the pool. Needs NP_TEST_DATABASE_URL (see engine.test.ts). */
import test, { after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.NP_TEST_DATABASE_URL;
if (url) process.env.JWT_SECRET ??= "integration-test-secret-integration-test";
after(async () => {
  const g = globalThis as unknown as { __mlmPool?: { end(): Promise<void> }; __mlmReadPool?: { end(): Promise<void> } };
  await Promise.allSettled([g.__mlmPool?.end(), g.__mlmReadPool?.end()]);
});

test("Level 15 within 30 days qualifies for the pool, later does not", { skip: !url }, async () => {
  process.env.DATABASE_URL = url;
  const { db, schema } = await import("@/db");
  const { eq, sql } = await import("drizzle-orm");
  const eng = await import("./engine");
  const { npMembers, npSettings, users } = schema;
  await db.execute(sql`truncate np_ledger, np_spins, np_packages, np_members, np_settings, np_team_legs, np_withdrawals, np_pool restart identity`);
  await db.insert(npSettings).values({ id: 1, enabled: true });

  const mk = async (n: string, s: string | null) =>
    (await db.insert(users).values({ email: `${n}-${Math.random()}@t.io`, passwordHash: "x", name: n, sponsorId: s, referralCode: `T${Math.random().toString(36).slice(2, 10)}` }).returning({ id: users.id }))[0].id;
  const pooled = async (id: string) => (await db.select().from(npMembers).where(eq(npMembers.userId, id)))[0].poolEligible;

  // chain of 17 members, each buying $500 (below the $1,000 route), 10 days apart from the top's activation
  const D0 = new Date("2026-12-01T10:00:00Z");
  const ids: string[] = [];
  let prev: string | null = null;
  for (let i = 0; i < 17; i++) { prev = await mk(`m${i}`, prev); ids.push(prev); }
  await eng.activatePackage(ids[0], 500, D0);
  for (let i = 1; i <= 14; i++) await eng.activatePackage(ids[i], 500, new Date(D0.getTime() + i * 86400000));
  assert.equal(await pooled(ids[0]), false, "14 levels is not enough");
  await eng.activatePackage(ids[15], 500, new Date(D0.getTime() + 20 * 86400000)); // level 15 under ids[0], day 20
  assert.equal(await pooled(ids[0]), true, "level 15 opened on day 20");
  assert.equal(await pooled(ids[1]), false, "ids[1] has only 14 levels");

  // too late for ids[1]: its 15th level opens on day 45 (activated day 1)
  await eng.activatePackage(ids[16], 500, new Date(D0.getTime() + 45 * 86400000));
  assert.equal(await pooled(ids[1]), false, "opened after 30 days does not qualify");
});
