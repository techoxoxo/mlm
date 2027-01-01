/**
 * Fills a DEMO copy of the database with 100 new-plan users (demo1..demo100@yopmail.com, one shared
 * password) and two weeks of history, so every page and flow can be tried by hand.
 *
 *   NP_DEMO_DATABASE_URL=postgres://localhost/mlm_np_demo npx tsx scripts/seed-np-demo.ts
 *
 * Refuses any database whose name does not end in _demo. Safe to re-run: it removes earlier demo users first.
 */
const url = process.env.NP_DEMO_DATABASE_URL;
if (!url) throw new Error("Set NP_DEMO_DATABASE_URL");
if (!/_demo\b/.test(url)) throw new Error("Refusing: the database name must end in _demo");
process.env.DATABASE_URL = url;
process.env.JWT_SECRET ??= "demo-secret-demo-secret-demo-secret-1234";

const PASSWORD = "Pixarrow@2027";
const at = (iso: string) => new Date(`${iso}+05:30`);

async function main() {
  const { db, schema, pool, readPool } = (await import("../src/db")) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { sql, eq, inArray } = await import("drizzle-orm");
  const { hashPassword, genReferralCode } = await import("../src/lib/auth");
  const eng = await import("../src/lib/newPlan/engine");
  const rewards = await import("../src/lib/newPlan/rewards");
  const wd = await import("../src/lib/newPlan/withdraw");
  const { withTxRetry } = await import("../src/lib/distribution");
  const { npMembers, npSettings, users } = schema;

  // clean earlier demo runs
  const old = (await db.select({ id: users.id }).from(users).where(sql`${users.email} ~ '^demo[0-9]+@yopmail\\.com$'`)).map((r: { id: string }) => r.id);
  if (old.length) {
    for (const t of ["np_ledger", "np_spins", "np_packages", "np_members", "np_withdrawals", "np_team_legs", "support_tickets", "transactions", "crypto_transactions"]) {
      await db.execute(sql.raw(`delete from ${t} where user_id in (${old.map((i: string) => `'${i}'`).join(",")})`));
    }
    await db.execute(sql.raw(`delete from np_team_legs where leg_id in (${old.map((i: string) => `'${i}'`).join(",")})`));
    await db.delete(users).where(inArray(users.id, old));
  }
  await db.execute(sql`truncate np_pool`);
  await db.execute(sql`select setval('np_members_member_no_seq', coalesce((select max(member_no) from np_members), 0) + 1, false)`);
  await db.insert(npSettings).values({ id: 1, enabled: true, launchedAt: at("2026-12-01T00:00:00") }).onConflictDoUpdate({ target: npSettings.id, set: { enabled: true, launchedAt: at("2026-12-01T00:00:00") } });

  // a completed gateway payment row, so demo gateway activations carry a real transaction id and payment info
  let payN = 0;
  const demoPayment = async (tx: any, userId: string, amount: number, when: Date) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const [r] = await tx.insert(schema.cryptoTransactions).values({
      userId, type: "deposit", status: "completed", amountUsdt: amount.toFixed(6), amountPoints: amount, network: "TRC20", gateway: "razcrypto",
      paymentId: `demo_pay_${Date.now()}_${++payN}`, txHash: `0xdemo${String(payN).padStart(6, "0")}`, createdAt: when, updatedAt: when,
    }).returning({ id: schema.cryptoTransactions.id });
    return r.id as string;
  };

  // ---- users and the sponsor tree
  const hash = await hashPassword(PASSWORD);
  const N = 100, UNSTARTED_FROM = 86;
  const first = ["Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Krishna", "Ishaan", "Rohan", "Ananya", "Diya", "Aadhya", "Saanvi", "Kavya", "Meera", "Priya", "Riya", "Neha", "Pooja"];
  const last = ["Sharma", "Verma", "Gupta", "Singh", "Yadav", "Beniwal", "Jain", "Mehta", "Reddy", "Nair", "Kumar", "Chopra"];
  const ids: string[] = [];
  const sponsorIdx: (number | null)[] = [];
  for (let i = 1; i <= N; i++) {
    let sp: number | null;
    if (i === 1) sp = null;
    else if (i <= 6) sp = 1; // five directs under the top member
    else if (i <= 22) sp = i === 7 ? 2 : i - 1; // a 16-long chain, to reach every ROI to ROI level
    else sp = 1 + Math.floor(Math.random() * (i - 1)); // the rest hang anywhere
    sponsorIdx.push(sp);
    const [r] = await db.insert(users).values({
      email: `demo${i}@yopmail.com`, passwordHash: hash,
      name: i === 1 ? "Demo Top Member" : `${first[i % first.length]} ${last[(i * 7) % last.length]}`,
      sponsorId: sp ? ids[sp - 1] : null, referralCode: genReferralCode(), role: "user",
      status: "registered", emailVerified: true,
      createdAt: new Date(at("2026-12-13T10:00:00").getTime() + i * 3600_000),
    }).returning({ id: users.id });
    ids.push(r.id);
  }
  console.log(`created ${N} users`);

  // ---- packages (Dec 14 to 18), in join order so sponsors always start first
  const sizes = [100, 100, 200, 300, 500, 500, 1000, 1000, 2000, 3000];
  const started: number[] = [];
  for (let i = 1; i < UNSTARTED_FROM; i++) {
    const amount = i === 1 ? 5000 : sizes[Math.floor(Math.random() * sizes.length)];
    const when = new Date(at("2026-12-14T10:00:00").getTime() + i * 3500_000);
    await withTxRetry(() => db.transaction(async (tx: any) => eng.activatePackageTx(tx, ids[i - 1], amount, when, { origin: i % 3 === 0 ? { kind: "system", note: "demo seed" } : { kind: "gateway", cryptoTxId: await demoPayment(tx, ids[i - 1], amount, when) } }))); // eslint-disable-line @typescript-eslint/no-explicit-any
    started.push(i);
  }
  // a few top-ups
  for (const i of [3, 9, 15, 30]) {
    await withTxRetry(() => db.transaction(async (tx: any) => eng.activatePackageTx(tx, ids[i - 1], 500, at("2026-12-19T12:00:00"), { origin: { kind: "gateway", cryptoTxId: await demoPayment(tx, ids[i - 1], 500, at("2026-12-19T12:00:00")) } }))); // eslint-disable-line @typescript-eslint/no-explicit-any
  }

  // ---- spins: weekdays, 11:00 IST, most members spin most days
  const spinDays = (days: string[]) => days;
  const spinOn = async (d: string) => {
    let n = 0;
    for (const i of started) {
      if (Math.random() > 0.85) continue;
      try { await eng.claimSpin(ids[i - 1], at(`${d}T11:00:00`)); n++; } catch { /* not yet active that day */ }
    }
    return n;
  };
  for (const d of spinDays(["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"])) {
    console.log(`spins ${d}: ${await spinOn(d)}`);
  }
  // Monday payout of the closed weeks, then this week's spins stay "held"
  const rel = await eng.releaseDueIncome(at("2026-12-28T09:00:00"));
  console.log("released", rel);
  try { await rewards.accrueSalary(at("2026-12-28T00:30:00")); await rewards.accrueRoyalty(at("2026-12-28T00:40:00")); } catch (e) { console.log("salary/royalty:", (e as Error).message); }
  for (const d of ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]) console.log(`spins ${d}: ${await spinOn(d)}`);

  // ---- a few withdrawal requests (left pending for the admin to approve)
  const rich = await db.select({ id: npMembers.userId, bal: npMembers.incomeBalance }).from(npMembers).orderBy(sql`income_balance desc`).limit(6);
  let w = 0;
  for (const r of rich) {
    const amt = Math.min(Math.floor(Number(r.bal)), 50);
    if (amt < 10) continue;
    try { await wd.requestWithdrawal(r.id, amt, `TDemoWallet${String(w + 1).padStart(4, "0")}xxxxxxxxxxxxxxxxxxxxxxxx`, at("2026-12-31T12:00:00")); w++; } catch (e) { console.log("withdrawal skipped:", (e as Error).message); }
  }
  console.log(`withdrawal requests: ${w}`);

  const [s] = (await db.execute(sql`select (select count(*) from np_members) m, (select count(*) from np_ledger) l, (select count(*) from np_spins) s, (select count(*) from np_withdrawals) w`)).rows;
  console.log("totals:", s);
  await pool.end?.(); await readPool?.end?.();
  void eq;
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
export {};
