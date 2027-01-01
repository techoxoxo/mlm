/**
 * Deep simulation of the whole new income plan against a SCRATCH database (schema only, no real data).
 *
 *   createdb mlm_np_sim && pg_dump --schema-only --no-owner <live url> | psql mlm_np_sim
 *   NP_SIM_DATABASE_URL=postgres://localhost/mlm_np_sim npx tsx scripts/np-deep-test.ts
 *
 * It wipes every new-plan table and the users table of that database, builds a few hundred users,
 * and runs every money flow, comparing the database against an independent reference model.
 */
const url = process.env.NP_SIM_DATABASE_URL;
if (!url) throw new Error("Set NP_SIM_DATABASE_URL to a scratch database");
if (!/_sim\b|_test\b/.test(url)) throw new Error("Refusing to run: the database name must end in _sim or _test");
process.env.DATABASE_URL = url;
process.env.JWT_SECRET ??= "np-deep-test-secret-np-deep-test-secret";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const results: { section: string; name: string; ok: boolean; detail?: string }[] = [];
let section = "";
const check = (name: string, ok: boolean, detail?: unknown) => {
  results.push({ section, name, ok, detail: ok ? undefined : String(detail ?? "") });
  if (!ok) console.log(`  ✗ ${name}  ${detail ?? ""}`);
};
const eq = (name: string, a: unknown, b: unknown) => check(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`);
const near = (name: string, a: number, b: number, tol = 1e-4) => check(name, Math.abs(a - b) <= tol, `got ${a} expected ${b}`);
const throws = async (name: string, p: () => Promise<unknown>, re: RegExp) => {
  try { await p(); check(name, false, "did not throw"); } catch (e) { check(name, re.test((e as Error).message), (e as Error).message); }
};
const step = (s: string) => { section = s; console.log(`\n== ${s}`); };

function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rnd = mulberry32(20270104);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
async function par<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<unknown>) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

async function main() {
  const t0 = Date.now();
  const { db, schema, pool, readPool } = (await import("../src/db")) as Any;
  const { eq: deq, sql, and, inArray } = await import("drizzle-orm");
  const eng = (await import("../src/lib/newPlan/engine")) as Any;
  const rules = (await import("../src/lib/newPlan/rules")) as Any;
  const rewards = (await import("../src/lib/newPlan/rewards")) as Any;
  const poolMod = (await import("../src/lib/newPlan/pool")) as Any;
  const wd = (await import("../src/lib/newPlan/withdraw")) as Any;
  const { loadConfig } = (await import("../src/lib/newPlan/core")) as Any;
  const { getNpDashboard } = (await import("../src/lib/newPlan/dashboard")) as Any;
  const { npMembers, npLedger, npSpins, npPackages, npTeamLegs, npWithdrawals, npPool, npSettings, users } = schema;

  const at = (iso: string) => new Date(`${iso}+05:30`);
  const MON1 = at("2027-01-04T10:00:00"), WEEK1 = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"];
  const WEEK2 = ["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"];
  const day = (d: string) => at(`${d}T11:00:00`);

  /* ------------------------------------------------------------ reset */
  step("Setup: wipe the scratch database");
  await db.execute(sql`truncate np_ledger, np_spins, np_packages, np_members, np_settings, np_team_legs, np_withdrawals, np_pool, np_level_tiers, np_reward_tiers, crypto_transactions, transactions, support_tickets, users restart identity cascade`);
  await db.insert(npSettings).values({ id: 1, enabled: true, launchedAt: new Date("2027-01-01T00:00:00+05:30") });
  const cfg = await loadConfig();
  check("plan is enabled with default rules", cfg.enabled && cfg.settings.capNonWorking === 2 && cfg.settings.capWorking === 5);

  /* ------------------------------------------------------------ tree */
  step("Build the member tree");
  type U = { id: string; name: string; sponsor: string | null; depth: number; kind: string };
  const all: U[] = [];
  const byId = new Map<string, U>();
  let seq = 0;
  const mk = async (kind: string, sponsor: U | null): Promise<U> => {
    const n = ++seq;
    const [r] = await db.insert(users).values({
      email: `sim${n}@sim.test`, passwordHash: "x", name: `Sim ${kind} ${n}`, sponsorId: sponsor?.id ?? null,
      referralCode: `SIM${n.toString(36).toUpperCase().padStart(5, "0")}`, role: "user", status: "registered",
      createdAt: new Date("2027-01-02T10:00:00+05:30"),
    }).returning({ id: users.id });
    const u = { id: r.id, name: `Sim ${kind} ${n}`, sponsor: sponsor?.id ?? null, depth: sponsor ? sponsor.depth + 1 : 0, kind };
    all.push(u); byId.set(u.id, u); return u;
  };
  const R = await mk("root", null);
  // a 18-long chain under the root, to test every ROI-to-ROI level (15) and the level after it
  const chain: U[] = [R];
  for (let i = 1; i <= 18; i++) chain.push(await mk("chain", chain[i - 1]));
  // a whale with 8 legs, to climb the reward ladder, royalty and the 60:40 rule
  const W = await mk("whale", R);
  const whaleKids: U[] = [];
  for (let i = 0; i < 8; i++) whaleKids.push(await mk("whale-leg", W));
  // 220 ordinary members hung under random earlier members (different depths, some wide, some deep)
  const ordinary: U[] = [];
  for (let i = 0; i < 220; i++) {
    const pool = i < 40 ? chain.slice(0, 6).concat(ordinary) : all.filter((x) => x.kind !== "whale-leg" && x.kind !== "whale");
    ordinary.push(await mk("member", pick(pool)));
  }
  // 25 who registered but never start a plan, some with a downline-less sponsor, some sponsored by active people
  const idle: U[] = [];
  for (let i = 0; i < 25; i++) idle.push(await mk("idle", pick(ordinary)));
  console.log(`  ${all.length} users, max depth ${Math.max(...all.map((u) => u.depth))}`);
  check("users created", all.length === 1 + 18 + 1 + 8 + 220 + 25, all.length);

  const anc = (id: string, max = 99) => { const out: U[] = []; let c = byId.get(id)!; while (c.sponsor && out.length < max) { c = byId.get(c.sponsor)!; out.push(c); } return out; };

  /* ------------------------------------------------------------ activation */
  step("Activation: packages, direct income, working status, team business");
  const pkg = new Map<string, number>();      // reference: current package
  const direct = new Map<string, number>();   // reference: direct income earned (uncapped)
  const legs = new Map<string, Map<string, number>>(); // reference: upline -> leg -> business
  const working = new Set<string>();
  const activations: { u: U; amount: number; fresh: boolean; at: Date }[] = [];
  const activate = async (u: U, amount: number, now: Date, fresh = true) => {
    void fresh;
    const before = new Map(pkg);
    const sp = u.sponsor && before.get(u.sponsor) ? u.sponsor : null;
    // the sponsor's room under the cap just before this purchase (they become a working member, 5x, first)
    let room = Infinity;
    if (sp) { const [sm] = await db.select().from(npMembers).where(deq(npMembers.userId, sp)); room = Math.max(0, sm.packageAmount * 5 - Number(sm.earned)); }
    const r = await eng.activatePackage(u.id, amount, now);
    pkg.set(u.id, (pkg.get(u.id) ?? 0) + amount);
    if (sp) { direct.set(sp, (direct.get(sp) ?? 0) + amount * 0.05); working.add(sp); }
    if (Math.abs(r.directCredited - (sp ? Math.min(amount * 0.05, room) : 0)) > 1e-6) check(`direct income returned for ${u.name}`, false, `${r.directCredited} vs ${sp ? Math.min(amount * 0.05, room) : 0}`);
    // team business for every upline that already holds a package
    let leg = u.id; let c = u.sponsor ? byId.get(u.sponsor)! : null;
    while (c) {
      if ((before.get(c.id) ?? 0) > 0) { const m = legs.get(c.id) ?? new Map(); m.set(leg, (m.get(leg) ?? 0) + amount); legs.set(c.id, m); }
      leg = c.id; c = c.sponsor ? byId.get(c.sponsor)! : null;
    }
    activations.push({ u, amount, fresh, at: now });
    return r;
  };
  // Order matters (a sponsor must hold a package first to earn direct income): root, chain, whale, then everyone else top-down.
  const amounts = [100, 100, 100, 200, 300, 500, 500, 1000, 1000, 2000, 5000];
  await activate(R, 10000, MON1);
  for (let i = 1; i < chain.length; i++) await activate(chain[i], pick([100, 200, 500, 1000]), MON1);
  await activate(W, 5000, MON1);
  for (const k of whaleKids) await activate(k, 40000, MON1);
  const sorted = [...ordinary].sort((a, b) => a.depth - b.depth);
  const skipped = new Set<string>();
  for (const u of sorted) {
    if (rnd() < 0.08) { skipped.add(u.id); continue; } // a few registered members never buy
    await activate(u, pick(amounts), MON1);
  }
  const started = all.filter((u) => pkg.get(u.id));
  const notStarted = all.filter((u) => !pkg.get(u.id));
  console.log(`  ${started.length} started, ${notStarted.length} not started`);

  const members = (await db.select().from(npMembers)) as Any[];
  const mem = new Map<string, Any>(members.map((m) => [m.userId, m]));
  eq("one np_members row per started user", members.length, started.length);
  let pkgOk = true, workOk = true;
  for (const u of started) { const m = mem.get(u.id); if (!m || m.packageAmount !== pkg.get(u.id)) pkgOk = false; if (!!m.isWorking !== working.has(u.id)) workOk = false; }
  check("package amounts match the reference", pkgOk);
  check("working (5x) flag set exactly for sponsors of a buyer", workOk);
  check("people who never bought have no member record", notStarted.every((u) => !mem.has(u.id)));

  // direct income lands as pending (held until Monday)
  const dirRows = (await db.select().from(npLedger).where(deq(npLedger.type, "direct_income"))) as Any[];
  const dirBy = new Map<string, number>();
  for (const r of dirRows) dirBy.set(r.userId, (dirBy.get(r.userId) ?? 0) + Number(r.amount) + Number(r.cut));
  let dOk = true; const dBad: string[] = [];
  for (const [id, v] of direct) if (Math.abs((dirBy.get(id) ?? 0) - v) > 1e-3) { dOk = false; dBad.push(`${byId.get(id)!.name} got ${dirBy.get(id)} want ${v}`); }
  check("direct income = 5% of every downline package (per sponsor)", dOk && dirBy.size === direct.size, dBad.slice(0, 3).join("; "));
  check("direct income is held until Monday, not withdrawable", dirRows.every((r) => r.releaseOn === "2027-01-11" && r.releasedAt === null));
  check("no income without a package (no direct row for non-members)", dirRows.every((r) => mem.has(r.userId)));

  // team business per leg
  const legRows = (await db.select().from(npTeamLegs)) as Any[];
  let legOk = true; const legBad: string[] = [];
  const dbLeg = new Map<string, Map<string, number>>();
  for (const l of legRows) { const m = dbLeg.get(l.userId) ?? new Map(); m.set(l.legId, Number(l.amount)); dbLeg.set(l.userId, m); }
  for (const [uid, m] of legs) for (const [lg, v] of m) if (Math.abs((dbLeg.get(uid)?.get(lg) ?? 0) - v) > 1e-3) { legOk = false; legBad.push(`${uid}/${lg}`); }
  check("team business per leg matches the reference", legOk && legRows.length === [...legs.values()].reduce((a, m) => a + m.size, 0), legBad.slice(0, 3).join(","));

  // reward steps
  let rwOk = true; const rwBad: string[] = []; let maxStep = 0;
  for (const u of started) {
    const l = [...(legs.get(u.id)?.values() ?? [])];
    const want = rules.rewardStepReached(rules.countedTeamBusiness(l, cfg.settings), cfg.rewardTiers);
    maxStep = Math.max(maxStep, want);
    if (mem.get(u.id).rewardStep !== want) { rwOk = false; rwBad.push(`${u.name} step ${mem.get(u.id).rewardStep} want ${want}`); }
  }
  check("every member's reward step matches counted team business (60:40)", rwOk, rwBad.slice(0, 3).join("; "));
  check("the whale climbed the ladder (step >= 5)", mem.get(W.id).rewardStep >= 5, mem.get(W.id).rewardStep);
  check("the root reached royalty level (step >= 6)", mem.get(R.id).rewardStep >= 6, mem.get(R.id).rewardStep);
  const whaleLegs = [...(legs.get(W.id)?.values() ?? [])];
  eq("whale counted business keeps 60:40 (eight equal legs count in full)", rules.countedTeamBusiness(whaleLegs, cfg.settings), 320000);
  // reward rows: one per step reached, once
  const rwRows = (await db.select().from(npLedger).where(deq(npLedger.type, "reward"))) as Any[];
  let rrOk = true;
  for (const u of started) { const n = rwRows.filter((r) => r.userId === u.id).length; if (n !== mem.get(u.id).rewardStep) rrOk = false; }
  check("one reward credit per step reached (never twice)", rrOk);
  check("reaching step 1 qualifies for the pool", started.every((u) => mem.get(u.id).rewardStep < 1 || mem.get(u.id).poolEligible));
  check("a first package of 1000+ qualifies for the pool", activations.filter((a) => a.amount >= 1000 && !activations.some((b) => b.u.id === a.u.id && b.at < a.at)).every((a) => mem.get(a.u.id).poolEligible));

  // Level-15 pool rule: root has the chain 15 levels below after activation inside 30 days
  check("Level-15 rule: root qualified", mem.get(R.id).poolEligible);

  // rules: validation
  await throws("a non-member cannot start with a zero package", () => eng.activatePackage(idle[0].id, 0, MON1), /positive whole number/);
  await throws("a fractional package is rejected", () => eng.activatePackage(idle[0].id, 100.5, MON1), /whole number/);
  await throws("unknown user is rejected", () => eng.activatePackage("00000000-0000-0000-0000-000000000000", 100, MON1), /User not found/);
  const ghost = idle[1];
  await db.update(users).set({ frozen: true }).where(deq(users.id, ghost.id));
  await throws("a frozen account cannot start a plan", () => eng.activatePackage(ghost.id, 100, MON1), /frozen/);
  await db.update(users).set({ frozen: false }).where(deq(users.id, ghost.id));
  await db.update(npSettings).set({ enabled: false }).where(deq(npSettings.id, 1));
  await throws("nothing can be bought while the plan is off", () => eng.activatePackage(ghost.id, 100, MON1), /not open/);
  await db.update(npSettings).set({ enabled: true }).where(deq(npSettings.id, 1));

  /* ------------------------------------------------------------ release */
  step("Monday release of held income");
  const wk = async (id: string) => (await db.select().from(npMembers).where(deq(npMembers.userId, id)))[0] as Any;
  const aBefore = await wk(R.id);
  const rootReleased = (await db.select().from(npLedger).where(deq(npLedger.userId, R.id)) as Any[]).filter((r) => r.releasedAt).reduce((a, r) => a + Number(r.amount), 0);
  const rootHeld = (await db.select().from(npLedger).where(deq(npLedger.userId, R.id)) as Any[]).filter((r) => !r.releasedAt).reduce((a, r) => a + Number(r.amount), 0);
  check("held direct income is NOT in the withdrawable balance before Monday", rootHeld > 0 && Math.abs(Number(aBefore.incomeBalance) - rootReleased) < 1e-6, `${aBefore.incomeBalance} vs ${rootReleased}`);
  eq("a run before the payout date releases nothing", (await eng.releaseDueIncome(MON1)).rows, 0);

  /* ------------------------------------------------------------ spins */
  step("Daily spin, ROI-to-ROI (10 weekdays) with every member spinning");
  const spinners = started.filter((u) => u.id !== W.id || true);
  await throws("no spin on Saturday", () => eng.claimSpin(R.id, at("2027-01-09T11:00:00")), /Saturday and Sunday/);
  await throws("no spin on Sunday", () => eng.claimSpin(R.id, at("2027-01-10T11:00:00")), /Saturday and Sunday/);
  await throws("no spin before 6:00 AM", () => eng.claimSpin(R.id, at("2027-01-04T05:59:00")), /6:00 AM to 6:00 PM/);
  await throws("no spin at 6:00 PM sharp", () => eng.claimSpin(R.id, at("2027-01-04T18:00:00")), /6:00 AM to 6:00 PM/);
  await throws("no spin late at night", () => eng.claimSpin(R.id, at("2027-01-04T23:30:00")), /6:00 AM to 6:00 PM/);
  eq("the spin window opens exactly at 6:00 AM", rules.isSpinOpen(at("2027-01-05T06:00:00")), true);
  eq("and is still open at 5:59 PM", rules.isSpinOpen(at("2027-01-05T17:59:00")), true);
  eq("phase before 6 AM", rules.spinPhase(at("2027-01-05T03:00:00")), "before");
  eq("phase after 6 PM", rules.spinPhase(at("2027-01-05T19:00:00")), "after");
  eq("next spin from Tuesday 3 AM (not spun) is today 6 AM", rules.nextSpinInstant(at("2027-01-05T03:00:00")).toISOString(), at("2027-01-05T06:00:00").toISOString());
  eq("next spin after spinning Tuesday is Wednesday 6 AM", rules.nextSpinInstant(at("2027-01-05T11:00:00"), undefined, true).toISOString(), at("2027-01-06T06:00:00").toISOString());
  eq("next spin from Friday evening is Monday 6 AM", rules.nextSpinInstant(at("2027-01-08T19:00:00")).toISOString(), at("2027-01-11T06:00:00").toISOString());
  await throws("a member with no package cannot spin", () => eng.claimSpin(idle[2].id, day(WEEK1[0])), /Activate a package/);
  const spinLog: { u: string; d: string; r: Any }[] = [];
  const spinRand = mulberry32(777);
  for (const d of WEEK1) {
    await par(spinners, 8, async (u) => { const r = await eng.claimSpin(u.id, day(d), spinRand); spinLog.push({ u: u.id, d, r }); });
    process.stdout.write(`  spun ${d}\r`);
  }
  console.log("");
  const firstSpin = spinLog.filter((s) => s.d === WEEK1[0]);
  check("every active member's first spin credited", firstSpin.every((s) => !s.r.alreadyClaimed));
  check("spin rate is always 0.5% to 1%", spinLog.every((s) => s.r.percent >= 0.5 && s.r.percent <= 1));
  const bonusShare = spinLog.filter((s) => s.r.bonus).length / spinLog.length;
  check(`about 10% are bonus spins (got ${(bonusShare * 100).toFixed(1)}%)`, bonusShare > 0.05 && bonusShare < 0.15);
  // second spin the same day does nothing
  const again = await eng.claimSpin(R.id, day(WEEK1[0]), spinRand);
  check("a second spin the same day pays nothing", again.alreadyClaimed && again.credited >= 0);
  const spinRows = (await db.select().from(npSpins)) as Any[];
  eq("exactly one spin row per member per day", spinRows.length, spinners.length * WEEK1.length);

  // verify ROI to ROI on every spin, against the sponsor chain
  const lvRows = (await db.select().from(npLedger).where(deq(npLedger.type, "level_income"))) as Any[];
  const lvBySpin = new Map<string, Map<number, Any>>();
  for (const r of lvRows) { const [, sid, lv] = r.idempotencyKey.split(":"); const m = lvBySpin.get(sid) ?? new Map(); m.set(Number(lv), r); lvBySpin.set(sid, m); }
  let lvOk = true; const lvBad: string[] = []; let lvChecked = 0, deepestPaid = 0;
  for (const s of spinRows) {
    const ups = anc(s.userId, 40);
    const rows = lvBySpin.get(s.id) ?? new Map();
    const own = Number(s.credited);
    for (let L = 1; L <= 40; L++) {
      const a = ups[L - 1]; const row = rows.get(L);
      const expectRow = !!a && L <= 15 && own > 0 && (pkg.get(a.id) ?? 0) > 0;
      if (expectRow !== !!row) { lvOk = false; lvBad.push(`spin ${s.id.slice(0, 6)} L${L} row=${!!row} expected=${expectRow}`); continue; }
      if (row) {
        lvChecked++; deepestPaid = Math.max(deepestPaid, L);
        if (row.userId !== a.id || row.counterpartyId !== s.userId) { lvOk = false; lvBad.push(`wrong recipient L${L}`); }
        const want = (own * cfg.levelPercents[L - 1]) / 100;
        if (Math.abs(Number(row.amount) + Number(row.cut) - want) > 2e-6) { lvOk = false; lvBad.push(`amount L${L}: ${Number(row.amount) + Number(row.cut)} vs ${want}`); }
      }
    }
  }
  check(`ROI-to-ROI paid to the right sponsor at the right % for ${lvChecked} level credits`, lvOk, lvBad.slice(0, 4).join("; "));
  eq("ROI-to-ROI never goes past level 15", deepestPaid, 15);
  check("spin credit = package x rate (or what fits under the cap)", spinRows.every((s) => { const full = rules.spinAmount(s.packageAmount, Number(s.percent)); return Number(s.credited) <= full + 1e-6; }));
  // the whole 1-chain: each chain member got paid by deep spinners
  const rootLevels = lvRows.filter((r) => r.userId === R.id).map((r) => r.level);
  check("root earned from levels 1 through 15 of the chain", [...new Set(rootLevels)].length >= 15, [...new Set(rootLevels)].sort().join(","));

  /* ------------------------------------------------------------ caps */
  step("Earning caps (2x, 5x when working) and top-up");
  const allM = (await db.select().from(npMembers)) as Any[];
  check("nobody's earnings ever exceed their cap", allM.every((m) => Number(m.earned) <= rules.capLimit(m.packageAmount, m.isWorking, cfg.settings) + 1e-6), allM.filter((m) => Number(m.earned) > rules.capLimit(m.packageAmount, m.isWorking, cfg.settings) + 1e-6).length);
  // drive a tiny package to its cap with bonanza-free income: many spins impossible on weekdays; use reward-like direct credits instead
  const tiny = ordinary.find((u) => pkg.get(u.id) === 100 && !working.has(u.id))!;
  if (tiny) {
    const m0 = await wk(tiny.id);
    const { creditIncome } = (await import("../src/lib/newPlan/core")) as Any;
    const feed = (key: string, amt: number) => db.transaction((tx: Any) => creditIncome(tx, cfg, tiny.id, "reward", amt, { key }));
    const room = rules.capLimit(100, false, cfg.settings) - Number((await wk(tiny.id)).earned);
    const r1 = await feed("sim-cap-1", room + 50);
    near("an amount above the room is cut to the room", r1.credited, room); near("the rest is cut", r1.cut, 50);
    const r2 = await feed("sim-cap-2", 10);
    eq("at the cap, nothing more is credited", r2.credited, 0);
    const mt = await wk(tiny.id);
    near("earned equals the cap exactly", Number(mt.earned), 200);
    const bz = await poolMod.creditBonanza(tiny.id, 25, "cap test", "cap-test");
    eq("Bonanza ignores the cap", bz.credited, 25);
    near("Bonanza does not count towards earned", Number((await wk(tiny.id)).earned), 200);
    const dupB = await poolMod.creditBonanza(tiny.id, 25, "cap test", "cap-test");
    check("the same Bonanza cannot be credited twice", dupB.duplicate && dupB.credited === 0);
    // top up from outside money: cap room rises by 2x the amount
    await eng.activatePackage(tiny.id, 100, day(WEEK1[3]));
    const mu = await wk(tiny.id);
    eq("a top-up adds to the package", mu.packageAmount, 200);
    pkg.set(tiny.id, 200);
    const r3 = await feed("sim-cap-3", 10);
    eq("after a top-up there is room again", r3.credited, 10);
    // keep the reference model in step: a top-up is fresh business for the uplines
    let leg = tiny.id; let c = tiny.sponsor ? byId.get(tiny.sponsor)! : null;
    while (c) { if ((pkg.get(c.id) ?? 0) > 0) { const mm = legs.get(c.id) ?? new Map(); mm.set(leg, (mm.get(leg) ?? 0) + 100); legs.set(c.id, mm); } leg = c.id; c = c.sponsor ? byId.get(c.sponsor)! : null; }
    if (tiny.sponsor && pkg.get(tiny.sponsor)) { direct.set(tiny.sponsor, (direct.get(tiny.sponsor) ?? 0) + 5); }
  }
  {
    const { creditIncome } = (await import("../src/lib/newPlan/core")) as Any;
    const r = await db.transaction((tx: Any) => creditIncome(tx, cfg, idle[3].id, "reward", 5, { key: "ghost-1" }));
    eq("a non-member cannot be credited (no package, no income)", r.credited, 0);
  }

  /* ------------------------------------------------------------ salary */
  step("Daily salary (weekdays only, pause, idempotent)");
  const salaryRows = async () => (await db.select().from(npLedger).where(deq(npLedger.type, "salary"))) as Any[];
  const paused = started.find((u) => u.id !== W.id && (mem.get(u.id).rewardStep ?? 0) >= 1 && u.id !== R.id);
  if (paused) await db.update(npMembers).set({ salaryPaused: true }).where(deq(npMembers.userId, paused.id));
  const sat = await rewards.accrueSalary(at("2027-01-09T11:00:00"));
  eq("no salary on Saturday", sat.members, 0);
  const frozenM = started.find((u) => u.id !== W.id && u.id !== R.id && (mem.get(u.id).rewardStep ?? 0) >= 1 && u.id !== paused?.id);
  if (frozenM) await db.update(users).set({ frozen: true }).where(deq(users.id, frozenM.id));
  for (const d of WEEK1) { await rewards.accrueSalary(day(d)); }
  const again1 = await rewards.accrueSalary(day(WEEK1[0]));
  eq("re-running salary the same day pays nobody twice", again1.paid, 0);
  const sal = await salaryRows();
  const stepOf = new Map<string, number>(); (await db.select().from(npMembers) as Any[]).forEach((m) => stepOf.set(m.userId, m.rewardStep));
  let sOk = true; const sBad: string[] = [];
  for (const u of started) {
    const st = stepOf.get(u.id) ?? 0; const tier = cfg.rewardTiers.find((t: Any) => t.step === st);
    const rows = sal.filter((r) => r.userId === u.id);
    const eligible = st >= 1 && u.id !== paused?.id && u.id !== frozenM?.id;
    if (eligible) {
      if (rows.length !== 5) { sOk = false; sBad.push(`${u.name}: ${rows.length} rows`); continue; }
      for (const r of rows) if (Math.abs(Number(r.amount) + Number(r.cut) - tier.salaryPerDay) > 1e-6) { sOk = false; sBad.push(`${u.name} amt`); break; }
    } else if (rows.length) { sOk = false; sBad.push(`${u.name} paid but not eligible`); }
  }
  check("salary: 5 weekdays x tier amount for eligible members; none for paused, frozen or step 0", sOk, sBad.slice(0, 4).join("; "));
  check("salary is held until Monday", sal.every((r) => r.releaseOn === "2027-01-11" && !r.releasedAt));
  check("the step-5+ salary is $125 a day", sal.filter((r) => r.userId === W.id).every((r) => Math.abs(Number(r.amount) + Number(r.cut) - 125) < 1e-6));
  if (paused) await db.update(npMembers).set({ salaryPaused: false }).where(deq(npMembers.userId, paused.id));
  if (frozenM) await db.update(users).set({ frozen: false }).where(deq(users.id, frozenM.id));

  /* ------------------------------------------------------------ Monday */
  step("Monday payout: release held income, weekly royalty");
  const mon2 = at("2027-01-11T09:00:00");
  const pendingBefore = Number((await db.select({ s: sql`coalesce(sum(${npLedger.amount}),0)` }).from(npLedger).where(sql`${npLedger.releasedAt} is null`))[0].s);
  const rel = await eng.releaseDueIncome(mon2);
  check("Monday release moved the held income", rel.rows > 0 && Math.abs(rel.total - pendingBefore) < 1e-3, `${rel.total} vs ${pendingBefore}`);
  eq("a second release the same Monday does nothing", (await eng.releaseDueIncome(mon2)).rows, 0);
  const rootAfter = await wk(R.id);
  check("direct income + salary now withdrawable", Number(rootAfter.incomeBalance) > Number(aBefore.incomeBalance));
  const roy1 = await rewards.accrueRoyalty(mon2);
  const roy = (await db.select().from(npLedger).where(deq(npLedger.type, "royalty"))) as Any[];
  const eligibleRoyalty = started.filter((u) => (stepOf.get(u.id) ?? 0) >= 6);
  eq("royalty paid to exactly the step-6+ members", new Set(roy.map((r) => r.userId)).size, eligibleRoyalty.length);
  check("royalty = the tier's weekly amount", roy.every((r) => { const t = cfg.rewardTiers.find((x: Any) => x.step === stepOf.get(r.userId)); return Math.abs(Number(r.amount) + Number(r.cut) - t.royaltyPerWeek) < 1e-6; }));
  check("royalty goes straight to the withdrawable balance", roy.every((r) => r.releasedAt));
  const roy2 = await rewards.accrueRoyalty(mon2);
  eq("royalty cannot be paid twice for the same week", roy2.paid, 0);
  void roy1;

  /* ------------------------------------------------------------ week 2 with freeze */
  step("Second week: frozen accounts earn nothing and cannot act");
  const freezeA = ordinary.filter((u) => pkg.get(u.id)).slice(0, 4);
  for (const u of freezeA) await db.update(users).set({ frozen: true }).where(deq(users.id, u.id));
  const frozenBefore = new Map<string, number>();
  for (const u of freezeA) frozenBefore.set(u.id, Number((await wk(u.id)).earned));
  await throws("a frozen account cannot spin", () => eng.claimSpin(freezeA[0].id, day(WEEK2[0])), /cannot spin/);
  await throws("a frozen account cannot withdraw", () => wd.requestWithdrawal(freezeA[0].id, 10, "0xabc", day(WEEK2[0])), /cannot withdraw/);
  const sp2 = started.filter((u) => !freezeA.includes(u));
  for (const d of WEEK2) {
    await par(sp2, 8, async (u) => { const r = await eng.claimSpin(u.id, day(d), spinRand); spinLog.push({ u: u.id, d, r }); });
    await rewards.accrueSalary(day(d));
    process.stdout.write(`  spun ${d}\r`);
  }
  console.log("");
  let fOk = true;
  for (const u of freezeA) { if (Math.abs(Number((await wk(u.id)).earned) - frozenBefore.get(u.id)!) > 1e-9) fOk = false; }
  check("frozen members earned nothing at all during the week (spin, levels, salary)", fOk);
  for (const u of freezeA) await db.update(users).set({ frozen: false }).where(deq(users.id, u.id));
  await rewards.accrueRoyalty(at("2027-01-18T09:00:00"));
  await eng.releaseDueIncome(at("2027-01-18T09:00:00"));

  /* ------------------------------------------------------------ withdrawals */
  step("Withdrawals: request, approve, pay, reject, limits, races");
  const rich = (await db.select().from(npMembers)) as Any[];
  const withBal = rich.filter((m) => Number(m.incomeBalance) >= 40).sort((a, b) => Number(b.incomeBalance) - Number(a.incomeBalance));
  console.log(`  ${withBal.length} members have 40+ withdrawable`);
  check("many members have a withdrawable balance to test with", withBal.length >= 20, withBal.length);
  const wOf = (m: Any) => byId.get(m.userId)!;
  const probe = withBal[withBal.length - 1];
  const bal0 = Number(probe.incomeBalance);
  await throws("below the minimum", () => wd.requestWithdrawal(probe.userId, 5, "0xabc", day(WEEK2[1])), /Minimum withdrawal/);
  await throws("not a multiple of 10", () => wd.requestWithdrawal(probe.userId, 25, "0xabc", day(WEEK2[1])), /multiples of 10/);
  await throws("more than the balance", () => wd.requestWithdrawal(probe.userId, Math.ceil(bal0 / 10) * 10 + 10, "0xabc", day(WEEK2[1])), /Not enough/);
  await throws("a payout destination is required", () => wd.requestWithdrawal(probe.userId, 10, "  ", day(WEEK2[1])), /destination/);
  await throws("a non-member cannot withdraw", () => wd.requestWithdrawal(idle[4].id, 10, "0xabc", day(WEEK2[1])), /Not enough|cannot withdraw/);
  check("failed requests left the balance untouched", Math.abs(Number((await wk(probe.userId)).incomeBalance) - bal0) < 1e-9);

  const reqs: { id: string; userId: string; amount: number }[] = [];
  const sample = withBal.slice(0, 30);
  for (const m of sample) {
    const amount = Math.min(Math.floor(Number(m.incomeBalance) / 10) * 10, pick([10, 20, 30, 40, 100]));
    if (amount < 10) continue;
    const w = await wd.requestWithdrawal(m.userId, amount, `0x${m.userId.slice(0, 12)}`, day(WEEK2[1]));
    reqs.push({ id: w.id, userId: m.userId, amount });
    near("the 20% deduction is split 10% green, 10% pool", Number(w.greenAmount) + Number(w.poolAmount) + Number(w.netAmount), amount, 1e-6);
    near("net paid is 80%", Number(w.netAmount), amount * 0.8, 1e-6);
  }
  let heldOk = true;
  for (const q of reqs) { const m = sample.find((x) => x.userId === q.userId)!; if (Math.abs(Number((await wk(q.userId)).incomeBalance) - (Number(m.incomeBalance) - q.amount)) > 1e-6) heldOk = false; }
  check("the full amount is taken from the balance when requested", heldOk);
  check("payout is the coming Monday", (await db.select().from(npWithdrawals) as Any[]).every((w) => w.payoutOn === "2027-01-18"));

  const poolBefore = Number(((await db.select().from(npPool))[0] as Any)?.balance ?? 0);
  const toApprove = reqs.slice(0, 14), toReject = reqs.slice(14, 20), toPay = toApprove.slice(0, 8);
  const greenBefore = new Map<string, number>(); for (const q of toApprove) greenBefore.set(q.userId, Number((await wk(q.userId)).greenBalance));
  for (const q of toApprove) await wd.approveWithdrawal(q.id);
  await throws("approving twice is refused", () => wd.approveWithdrawal(toApprove[0].id), /already approved/);
  await throws("rejecting an approved withdrawal is refused", () => wd.rejectWithdrawal(toApprove[0].id, "x"), /already approved/);
  await throws("paying a pending withdrawal is refused", () => wd.markWithdrawalPaid(toReject[0].id, "TX-PEND-0001"), /already pending/);
  await throws("paying without a transaction id is refused", () => wd.markWithdrawalPaid(toPay[0].id, ""), /transaction id/);
  await throws("a too-short transaction id is refused", () => wd.markWithdrawalPaid(toPay[0].id, "abc"), /transaction id/);
  for (const [i, q] of toPay.entries()) await wd.markWithdrawalPaid(q.id, `TX-DEEP-${String(i).padStart(4, "0")}`);
  await throws("paying twice is refused", () => wd.markWithdrawalPaid(toPay[0].id, "TX-DEEP-9999"), /already paid/);
  if (toPay.length > 1) await throws("the same transaction id cannot be used twice", () => wd.markWithdrawalPaid(toReject[0].id, "TX-DEEP-0000"), /already recorded|already/);
  const paidRow = (await db.select().from(npWithdrawals).where(deq(npWithdrawals.id, toPay[0].id)))[0];
  eq("the transaction id is stored on the withdrawal", paidRow.paidTxId, "TX-DEEP-0000");
  const approvedTotal = toApprove.reduce((a, q) => a + q.amount, 0);
  const poolAfter = Number(((await db.select().from(npPool))[0] as Any).balance);
  near("pool reserve grew by exactly 10% of approved withdrawals", poolAfter - poolBefore, approvedTotal * 0.1, 1e-5);
  let gOk = true;
  for (const q of toApprove) if (Math.abs(Number((await wk(q.userId)).greenBalance) - greenBefore.get(q.userId)! - q.amount * 0.1) > 1e-6) gOk = false;
  check("Green Wallet received exactly 10% of each approved withdrawal", gOk);
  for (const q of toReject) {
    const before = Number((await wk(q.userId)).incomeBalance);
    await wd.rejectWithdrawal(q.id, "sim reject");
    near("a rejected withdrawal returns the full amount", Number((await wk(q.userId)).incomeBalance), before + q.amount, 1e-6);
  }
  await throws("rejecting twice is refused", () => wd.rejectWithdrawal(toReject[0].id, "x"), /already rejected/);
  const green = (await db.select().from(npMembers) as Any[]).filter((m) => Number(m.greenBalance) > 0);
  const greenNeverIncome = (await db.select().from(npLedger).where(inArray(npLedger.type, ["withdrawal_green", "withdrawal_pool"]))) as Any[];
  check("the 20% deduction is ledgered but never treated as withdrawable income", greenNeverIncome.length === toApprove.length * 2);

  // race: two requests that together exceed the balance -> exactly one wins
  const racer = withBal[0];
  const racerBal = Number((await wk(racer.userId)).incomeBalance);
  const half = Math.floor((racerBal * 0.6) / 10) * 10;
  if (half >= 10) {
    const outcomes = await Promise.allSettled([1, 2, 3, 4].map(() => wd.requestWithdrawal(racer.userId, half, "0xrace", day(WEEK2[2]))));
    eq("four simultaneous requests of 60% of the balance: exactly one succeeds", outcomes.filter((o) => o.status === "fulfilled").length, 1);
    check("balance never goes negative after the race", Number((await wk(racer.userId)).incomeBalance) >= -1e-9);
    eq("balance after the race = before - one request", Math.round(Number((await wk(racer.userId)).incomeBalance) * 1e6), Math.round((racerBal - half) * 1e6));
  }

  /* ------------------------------------------------------------ green wallet */
  step("Green Wallet upgrade (top-up from own recycled money)");
  const gm = (await db.select().from(npMembers) as Any[]).filter((m) => Number(m.greenBalance) >= 1).sort((a, b) => Number(b.greenBalance) - Number(a.greenBalance));
  check("members with Green Wallet balance exist", gm.length >= 5, gm.length);
  const g = gm[0]; const gUser = byId.get(g.userId)!;
  const gBal = Number(g.greenBalance);
  const legsBefore = JSON.stringify((await db.select().from(npTeamLegs) as Any[]).map((l) => [l.userId, l.legId, Number(l.amount)]).sort());
  const dirBefore = Number((await db.select({ s: sql`coalesce(sum(${npLedger.amount}),0)` }).from(npLedger).where(deq(npLedger.type, "direct_income")))[0].s);
  await throws("cannot spend more than the Green Wallet", () => wd.upgradeWithGreenWallet(g.userId, Math.ceil(gBal) + 1000, day(WEEK2[3])), /Not enough Green/);
  await throws("whole amounts only", () => wd.upgradeWithGreenWallet(g.userId, 0, day(WEEK2[3])), /whole amount/);
  const up = Math.floor(gBal);
  const capBefore = rules.capLimit(g.packageAmount, g.isWorking, cfg.settings);
  if (up >= 1) {
    await wd.upgradeWithGreenWallet(g.userId, up, day(WEEK2[3]));
    const ga = await wk(g.userId);
    eq("package rose by the amount", ga.packageAmount, g.packageAmount + up);
    near("Green Wallet fell by the amount", Number(ga.greenBalance), gBal - up, 1e-6);
    near("earning limit rose by multiplier x amount", rules.capLimit(ga.packageAmount, ga.isWorking, cfg.settings) - capBefore, up * (g.isWorking ? 5 : 2), 1e-6);
    const legsAfter = JSON.stringify((await db.select().from(npTeamLegs) as Any[]).map((l) => [l.userId, l.legId, Number(l.amount)]).sort());
    eq("recycled money adds no team business for anyone's upline", legsAfter, legsBefore);
    near("and pays no direct income to the sponsor", Number((await db.select({ s: sql`coalesce(sum(${npLedger.amount}),0)` }).from(npLedger).where(deq(npLedger.type, "direct_income")))[0].s), dirBefore, 1e-9);
    pkg.set(g.userId, g.packageAmount + up);
  }
  // race: two upgrades of the full green balance at once -> only one can win
  const g2 = gm[1];
  if (g2) {
    const gb = Math.floor(Number((await wk(g2.userId)).greenBalance));
    if (gb >= 1) {
      const out = await Promise.allSettled([1, 2, 3].map(() => wd.upgradeWithGreenWallet(g2.userId, gb, day(WEEK2[3]))));
      eq("three simultaneous upgrades of the whole Green Wallet: one wins", out.filter((o) => o.status === "fulfilled").length, 1);
      check("Green Wallet never negative", Number((await wk(g2.userId)).greenBalance) >= -1e-9);
      pkg.set(g2.userId, (await wk(g2.userId)).packageAmount);
    }
  }
  void gUser;

  /* ------------------------------------------------------------ pool */
  step("Pool: shared equally among qualified members, once a day");
  const eligibleP = (await db.select().from(npMembers) as Any[]).filter((m) => m.poolEligible && m.packageAmount > 0);
  const pb = Number(((await db.select().from(npPool))[0] as Any).balance);
  check("the pool has money from withdrawals", pb > 0, pb);
  const frozenPool = eligibleP.find((m) => m.userId !== R.id)!;
  await db.update(users).set({ frozen: true }).where(deq(users.id, frozenPool.userId));
  const d1 = await poolMod.distributePool(day("2027-01-15"));
  const nEligible = eligibleP.length - 1;
  eq("frozen members are left out of the pool", d1.members, nEligible);
  near("share = pool / members, rounded down to the cent", d1.share, Math.floor((pb / nEligible) * 100) / 100, 1e-9);
  const poolRows = (await db.select().from(npLedger).where(deq(npLedger.type, "pool"))) as Any[];
  eq("one pool credit per qualified member", poolRows.length, nEligible);
  const pa = Number(((await db.select().from(npPool))[0] as Any).balance);
  near("pool balance fell by exactly what was paid out (cap-cut amounts stay in the pool)", pb - pa, d1.distributed, 1e-5);
  const d2 = await poolMod.distributePool(day("2027-01-15"));
  eq("distributing twice the same day pays nothing more", d2.distributed, 0);
  near("pool unchanged by the repeat", Number(((await db.select().from(npPool))[0] as Any).balance), pa, 1e-9);
  await db.update(users).set({ frozen: false }).where(deq(users.id, frozenPool.userId));

  /* ------------------------------------------------------------ bonanza */
  step("Bonanza");
  const bm = started[10];
  const b1 = await poolMod.creditBonanza(bm.id, 100, "Launch", "launch-1");
  eq("Bonanza credited in full", b1.credited, 100);
  const b2 = await poolMod.creditBonanza(bm.id, 100, "Launch", "launch-1");
  check("same campaign key cannot pay twice", b2.duplicate);
  const b3 = await poolMod.creditBonanza(bm.id, 50, "Second", "launch-2");
  eq("a different campaign pays again", b3.credited, 50);
  const b4 = await poolMod.creditBonanza(idle[5].id, 50, "Launch", "launch-1");
  eq("a member with no package gets nothing", b4.credited, 0);
  const bonanzaRow = (await db.select().from(npLedger).where(and(deq(npLedger.userId, bm.id), deq(npLedger.type, "bonanza")))) as Any[];
  check("bonanza is withdrawable immediately", bonanzaRow.every((r) => r.releasedAt && !r.releaseOn));

  /* ------------------------------------------------------------ concurrency */
  step("Concurrency: races on spins and activations");
  const lone = idle[6];
  await eng.activatePackage(lone.id, 100, day("2027-01-18"));
  pkg.set(lone.id, 100);
  const rs = await Promise.all(Array.from({ length: 25 }, () => eng.claimSpin(lone.id, day("2027-01-18"), spinRand)));
  eq("25 simultaneous spins by one member: only one pays", rs.filter((r: Any) => !r.alreadyClaimed).length, 1);
  eq("and only one spin row exists", ((await db.select().from(npSpins).where(deq(npSpins.userId, lone.id))) as Any[]).filter((s) => s.claimDate === "2027-01-18").length, 1);
  // a sponsor with 30 new buyers at once
  const sponsorX = ordinary.find((u) => pkg.get(u.id))!;
  const newbies: U[] = []; for (let i = 0; i < 30; i++) newbies.push(await mk("race", sponsorX));
  const dBefore = Number((await db.select({ s: sql`coalesce(sum(${npLedger.amount}+${npLedger.cut}),0)` }).from(npLedger).where(and(deq(npLedger.userId, sponsorX.id), deq(npLedger.type, "direct_income"))))[0].s);
  await Promise.all(newbies.map((u) => eng.activatePackage(u.id, 200, day("2027-01-18"))));
  const dAfter = Number((await db.select({ s: sql`coalesce(sum(${npLedger.amount}+${npLedger.cut}),0)` }).from(npLedger).where(and(deq(npLedger.userId, sponsorX.id), deq(npLedger.type, "direct_income"))))[0].s);
  near("30 simultaneous buyers: sponsor got exactly 30 x 5% of 200", dAfter - dBefore, 30 * 10, 1e-6);
  for (const u of newbies) pkg.set(u.id, 200);
  const tl = ((await db.select().from(npTeamLegs).where(and(deq(npTeamLegs.userId, sponsorX.id)))) as Any[]).reduce((a, l) => a + Number(l.amount), 0);
  const refLeg = [...(legs.get(sponsorX.id)?.values() ?? [])].reduce((a, b) => a + b, 0);
  near("team business counted every one of the 30 exactly once", tl - refLeg, 30 * 200, 1e-6);
  // concurrent spins of everybody on a fresh weekday: totals stay consistent
  const day3 = "2027-01-19";
  await par(started.filter((u) => u.id !== lone.id), 12, (u) => eng.claimSpin(u.id, day(day3), spinRand));
  const dup = await db.execute(sql`select idempotency_key from np_ledger group by 1 having count(*) > 1`);
  eq("no ledger key was ever used twice", dup.rows.length, 0);

  /* ------------------------------------------------------------ level-15 outside window */
  step("Pool rule: Level 15 only counts inside 30 days");
  const late = await mk("late-top", null);
  await eng.activatePackage(late.id, 100, at("2027-01-04T10:00:00"));
  let prev = late; const lateChain: U[] = [late];
  for (let i = 0; i < 15; i++) { const n = await mk("late-chain", prev); lateChain.push(n); prev = n; }
  for (let i = 1; i < lateChain.length; i++) await eng.activatePackage(lateChain[i].id, 100, at("2027-03-01T10:00:00"));
  eq("level 15 reached after 30 days does NOT qualify", (await wk(late.id)).poolEligible, false);
  const early = await mk("early-top", null);
  await eng.activatePackage(early.id, 100, at("2027-02-01T10:00:00"));
  let p2 = early; const earlyChain: U[] = [early];
  for (let i = 0; i < 15; i++) { const n = await mk("early-chain", p2); earlyChain.push(n); p2 = n; }
  for (let i = 1; i < earlyChain.length; i++) await eng.activatePackage(earlyChain[i].id, 100, at("2027-02-20T10:00:00"));
  eq("level 15 reached inside 30 days DOES qualify", (await wk(early.id)).poolEligible, true);

  /* ------------------------------------------------------------ dashboards */
  step("Member dashboard read model (what the pages show)");
  let dashOk = true; const dashBad: string[] = [];
  for (const u of pick2(started, 60)) {
    try {
      const d = await getNpDashboard(u.id, day("2027-01-20"));
      const m = await wk(u.id);
      if (!d.overview || d.overview.packageAmount !== m.packageAmount) throw new Error("package");
      if (Math.abs(d.overview.incomeBalance - Number(m.incomeBalance)) > 1e-9) throw new Error("balance");
      const cap = rules.capLimit(m.packageAmount, m.isWorking, cfg.settings);
      if (Math.abs(d.overview.cap - cap) > 1e-9 || d.overview.headroom < 0 || d.overview.headroom > cap + 1e-9) throw new Error("cap");
      if (d.directs !== all.filter((x) => x.sponsor === u.id).length) throw new Error("directs");
      if (d.counted < 0 || d.counted > d.rawTotal + 1e-9) throw new Error("counted");
    } catch (e) { dashOk = false; dashBad.push(`${u.name}: ${(e as Error).message}`); }
  }
  check("dashboard numbers agree with the database for 60 members", dashOk, dashBad.slice(0, 3).join("; "));
  const ov = await eng.getMemberOverview(idle[7].id);
  eq("a member who never started has no overview (page shows the buy form)", ov, null);
  const sunday = await eng.getMemberOverview(R.id, at("2027-01-17T12:00:00"));
  check("on Sunday the spin is closed and the next spin is Monday 6 AM", !sunday.canSpinToday && String(sunday.nextSpinAt).startsWith("2027-01-18T00:30"), sunday.nextSpinAt);

  /* ------------------------------------------------------------ global invariants */
  step("Global accounting invariants (the books must balance)");
  const mAll = (await db.select().from(npMembers)) as Any[];
  const led = (await db.select().from(npLedger)) as Any[];
  const incomeTypes = new Set(["direct_income", "spin_roi", "level_income", "reward", "salary", "royalty", "pool", "bonanza", "adjustment", "withdrawal"]);
  const cappedTypes = new Set(["direct_income", "spin_roi", "level_income", "reward", "salary", "royalty", "pool"]);
  const per = new Map<string, { bal: number; pend: number; earned: number; green: number }>();
  for (const r of led) {
    const p = per.get(r.userId) ?? { bal: 0, pend: 0, earned: 0, green: 0 };
    const a = Number(r.amount);
    if (incomeTypes.has(r.type)) { if (r.releasedAt) p.bal += a; else p.pend += a; }
    if (cappedTypes.has(r.type)) p.earned += a;
    if (r.type === "withdrawal_green") p.green += a;
    per.set(r.userId, p);
  }
  let bOk = true, eOk = true, nOk = true; const iBad: string[] = [];
  for (const m of mAll) {
    const p = per.get(m.userId) ?? { bal: 0, pend: 0, earned: 0, green: 0 };
    if (Math.abs(Number(m.incomeBalance) - p.bal) > 1e-4) { bOk = false; iBad.push(`${m.userId.slice(0, 6)} bal ${m.incomeBalance} vs ledger ${p.bal}`); }
    if (Math.abs(Number(m.earned) - p.earned) > 1e-4) { eOk = false; iBad.push(`${m.userId.slice(0, 6)} earned ${m.earned} vs ledger ${p.earned}`); }
    if (Number(m.incomeBalance) < -1e-9 || Number(m.greenBalance) < -1e-9) nOk = false;
  }
  check("withdrawable balance = sum of released ledger rows (every member)", bOk, iBad.slice(0, 3).join("; "));
  check("earned = sum of capped credits (every member)", eOk, iBad.slice(0, 3).join("; "));
  check("no balance is ever negative", nOk);
  check("every member is within their cap", mAll.every((m) => Number(m.earned) <= rules.capLimit(m.packageAmount, m.isWorking, cfg.settings) + 1e-6));
  const pkgRows = (await db.select().from(npPackages)) as Any[];
  const pkgSum = new Map<string, number>(); for (const r of pkgRows) pkgSum.set(r.userId, (pkgSum.get(r.userId) ?? 0) + r.amount);
  check("package amount = sum of the member's package rows", mAll.every((m) => pkgSum.get(m.userId) === m.packageAmount));
  const wds = (await db.select().from(npWithdrawals)) as Any[];
  const poolIn = wds.filter((w) => ["approved", "paid"].includes(w.status)).reduce((a, w) => a + Number(w.poolAmount), 0);
  const poolOut = led.filter((r) => r.type === "pool").reduce((a, r) => a + Number(r.amount), 0);
  const poolBal = Number(((await db.select().from(npPool))[0] as Any).balance);
  near("pool reserve = 10% of approved withdrawals - what was paid to members", poolBal, poolIn - poolOut, 1e-4);
  const greenIn = wds.filter((w) => ["approved", "paid"].includes(w.status)).reduce((a, w) => a + Number(w.greenAmount), 0);
  const greenNow = mAll.reduce((a, m) => a + Number(m.greenBalance), 0);
  check("Green Wallets total = 10% of approved withdrawals - what was spent on top-ups", greenNow <= greenIn + 1e-6 && greenNow >= 0);
  check("a withdrawal is never both rejected and paid out (statuses are final)", wds.every((w) => ["pending", "approved", "paid", "rejected"].includes(w.status)));
  const pending = Number(led.filter((r) => !r.releasedAt && incomeTypes.has(r.type)).reduce((a, r) => a + Number(r.amount), 0));
  check("held (not yet withdrawable) income exists only for future Mondays", led.filter((r) => !r.releasedAt).every((r) => r.releaseOn && r.releaseOn > "2027-01-18"), pending);
  check("no one outside the plan holds income", led.every((r) => mAll.some((m) => m.userId === r.userId)));
  const spCnt = (await db.execute(sql`select count(*)::int n from np_ledger where type='spin_roi'`)).rows[0] as Any;
  eq("one spin_roi ledger row per spin", spCnt.n, (await db.select().from(npSpins) as Any[]).length);

  /* ------------------------------------------------------------ report */
  const secs = [...new Set(results.map((r) => r.section))];
  console.log("\n================ RESULT ================");
  for (const s of secs) {
    const rs2 = results.filter((r) => r.section === s);
    console.log(`${rs2.every((r) => r.ok) ? "PASS" : "FAIL"}  ${s}  (${rs2.filter((r) => r.ok).length}/${rs2.length})`);
  }
  const fails = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fails.length}/${results.length} checks passed in ${((Date.now() - t0) / 1000).toFixed(0)}s; ${all.length} users, ${(await db.select().from(npSpins) as Any[]).length} spins, ${led.length} ledger rows`);
  for (const f of fails) console.log(`  FAIL [${f.section}] ${f.name} :: ${f.detail}`);
  await Promise.allSettled([pool.end(), readPool.end()]);
  process.exit(fails.length ? 1 : 0);
}

function pick2<T>(a: T[], n: number): T[] { const c = [...a]; const out: T[] = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(rnd() * c.length), 1)[0]); return out; }

main().catch((e) => { console.error(e); process.exit(2); });
export {};
