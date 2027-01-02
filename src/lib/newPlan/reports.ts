import ExcelJS from "exceljs";
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { decrypt } from "@/lib/crypto";
import { loadConfig } from "./core";
import { capLimit, dateKey } from "./rules";
import { newPlanUserScope } from "./scope";
import { loadDownline } from "./tree";

const { users, npMembers, npLedger, npPackages, npWithdrawals, npPool } = schema;

/* ------------------------------------------------------------------ shapes */

export type ColType = "text" | "money" | "date" | "int";
export type Col = { header: string; type: ColType; width?: number };
export type Cell = string | number | Date | null;
export type ReportData = { columns: Col[]; rows: Cell[][] };
export type Range = { from: string | null; to: string | null };
export type ReportDef = { key: string; title: string; what: string; ranged: boolean };

export const ROW_LIMIT = 50_000;

export const INCOME_TYPES = ["spin_roi", "level_income", "direct_income", "salary", "royalty", "reward", "pool", "bonanza"] as const;
export const INCOME_NAME: Record<string, string> = {
  spin_roi: "My spin (ROI)", level_income: "ROI of ROI", direct_income: "Direct income", salary: "Salary",
  royalty: "Royalty", reward: "Reward", pool: "Pool share", bonanza: "Bonanza",
};
const SOURCE_NAME: Record<string, string> = { gateway: "Gateway payment", admin: "Started by admin (paid outside the gateway)", system: "Started by system (paid outside the gateway)", green_wallet: "Green Wallet top-up" };
const WD_STATUS: Record<string, string> = { pending: "Waiting for approval", approved: "Approved, not paid yet", paid: "Paid", rejected: "Rejected (returned)" };

export const ADMIN_REPORTS: ReportDef[] = [
  { key: "members", title: "All members", what: "Every new-plan member: package, earnings, balances and reward step.", ranged: false },
  { key: "packages", title: "Packages and money received", what: "Every package started or topped up, and how it was activated (gateway payment or bypass, with the payment id).", ranged: true },
  { key: "withdrawals", title: "Withdrawals", what: "Every withdrawal: the amount requested, what to send, status, and the transaction id once paid.", ranged: true },
  { key: "income", title: "Income credited to members", what: "Every income entry: when, who earned it, which income it was, and from whom.", ranged: true },
  { key: "income-summary", title: "Income summary by type", what: "Totals for each of the 8 incomes: credited, already in balances, and held until Monday.", ranged: true },
  { key: "funds", title: "Funds summary", what: "Money received, paid out, what is still owed and whether it is covered.", ranged: false },
];
export const USER_REPORTS: ReportDef[] = [
  { key: "income", title: "My income", what: "Every income you earned: when, which income, from whom and how much.", ranged: true },
  { key: "income-summary", title: "My income summary", what: "How much each of the 8 incomes paid you in total.", ranged: true },
  { key: "withdrawals", title: "My withdrawals", what: "Your withdrawals, what you received and the transaction id once paid.", ranged: true },
  { key: "packages", title: "My packages", what: "Your package purchases and top-ups.", ranged: true },
  { key: "team", title: "My team", what: "Everyone in your team down to 15 levels, with their package.", ranged: false },
];

/* ------------------------------------------------------------------ date range (in the plan's time zone) */

function tzOffsetMs(at: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(at.getTime() / 1000) * 1000;
}
/** Midnight at the start of `key` (YYYY-MM-DD) in the plan's time zone. */
function startOfDay(key: string, tz: string) {
  const guess = new Date(`${key}T00:00:00Z`);
  return new Date(guess.getTime() - tzOffsetMs(guess, tz));
}
const KEY = /^\d{4}-\d{2}-\d{2}$/;
export function parseRange(from?: string, to?: string): Range {
  return { from: from && KEY.test(from) ? from : null, to: to && KEY.test(to) ? to : null };
}
function bounds(r: Range, tz: string) {
  const lo = r.from ? startOfDay(r.from, tz) : null;
  let hi: Date | null = null;
  if (r.to) { const next = new Date(startOfDay(r.to, tz).getTime() + 26 * 3600_000); hi = startOfDay(dateKey(next, tz), tz); }
  return { lo, hi };
}

/* ------------------------------------------------------------------ the reports */

export async function runReport(scope: "admin" | "user", key: string, range: Range, userId?: string): Promise<{ title: string; data: ReportData } | null> {
  const cfg = await loadConfig();
  const tz = cfg.settings.timezone;
  const { lo, hi } = bounds(range, tz);
  const within = (col: AnyPgColumn) => and(lo ? gte(col, lo) : undefined, hi ? lt(col, hi) : undefined);
  const uid = scope === "user" ? userId! : null;
  const def = (scope === "admin" ? ADMIN_REPORTS : USER_REPORTS).find((d) => d.key === key);
  if (!def) return null;
  const money: Col["type"] = "money";

  /* ---- income entries (admin: everyone, user: just me) */
  if (key === "income") {
    const rows = await db
      .select({ r: npLedger, name: users.name, cp: sql<string | null>`cp.name`, memberNo: npMembers.memberNo })
      .from(npLedger)
      .innerJoin(users, eq(users.id, npLedger.userId))
      .leftJoin(npMembers, eq(npMembers.userId, npLedger.userId))
      .leftJoin(sql`users cp`, sql`cp.id = ${npLedger.counterpartyId}`)
      .where(and(inArray(npLedger.type, [...INCOME_TYPES]), uid ? eq(npLedger.userId, uid) : undefined, within(npLedger.createdAt)))
      .orderBy(desc(npLedger.createdAt))
      .limit(ROW_LIMIT);
    const status = (r: typeof npLedger.$inferSelect) => (r.releasedAt ? "In balance" : r.releaseOn ? `Held, pays out ${r.releaseOn}` : "Held");
    if (scope === "user") {
      return { title: def.title, data: {
        columns: [{ header: "Date", type: "date", width: 20 }, { header: "Income", type: "text", width: 18 }, { header: "From", type: "text", width: 22 }, { header: "Team level", type: "int" }, { header: "Amount ($)", type: money }, { header: "Cut by earning limit ($)", type: money, width: 22 }, { header: "Status", type: "text", width: 26 }],
        rows: rows.map((x) => [x.r.createdAt, INCOME_NAME[x.r.type] ?? x.r.type, x.cp ?? "", x.r.level ?? null, Number(x.r.amount), Number(x.r.cut), status(x.r)]),
      } };
    }
    return { title: def.title, data: {
      columns: [{ header: "Date", type: "date", width: 20 }, { header: "Member no", type: "int" }, { header: "Member", type: "text", width: 24 }, { header: "Income", type: "text", width: 18 }, { header: "From", type: "text", width: 22 }, { header: "Team level", type: "int" }, { header: "Amount ($)", type: money }, { header: "Cut by earning limit ($)", type: money, width: 22 }, { header: "Status", type: "text", width: 26 }],
      rows: rows.map((x) => [x.r.createdAt, x.memberNo ?? null, x.name, INCOME_NAME[x.r.type] ?? x.r.type, x.cp ?? "", x.r.level ?? null, Number(x.r.amount), Number(x.r.cut), status(x.r)]),
    } };
  }

  if (key === "income-summary") {
    const rows = await db
      .select({
        type: npLedger.type, n: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${npLedger.amount}),0)`,
        paid: sql<string>`coalesce(sum(case when ${npLedger.releasedAt} is not null then ${npLedger.amount} else 0 end),0)`,
        held: sql<string>`coalesce(sum(case when ${npLedger.releasedAt} is null then ${npLedger.amount} else 0 end),0)`,
        cut: sql<string>`coalesce(sum(${npLedger.cut}),0)`,
      })
      .from(npLedger)
      .where(and(inArray(npLedger.type, [...INCOME_TYPES]), uid ? eq(npLedger.userId, uid) : undefined, within(npLedger.createdAt)))
      .groupBy(npLedger.type);
    const by = new Map(rows.map((r) => [r.type as string, r]));
    const out: Cell[][] = [...INCOME_TYPES].map((t) => {
      const r = by.get(t);
      return [INCOME_NAME[t], r?.n ?? 0, Number(r?.total ?? 0), Number(r?.paid ?? 0), Number(r?.held ?? 0), Number(r?.cut ?? 0)];
    });
    out.push(["TOTAL", out.reduce((a, r) => a + (r[1] as number), 0), ...[2, 3, 4, 5].map((i) => out.reduce((a, r) => a + (r[i] as number), 0))]);
    return { title: def.title, data: { columns: [{ header: "Income", type: "text", width: 22 }, { header: "Entries", type: "int" }, { header: "Credited ($)", type: money }, { header: "In balance ($)", type: money }, { header: "Held until Monday ($)", type: money, width: 22 }, { header: "Cut by earning limit ($)", type: money, width: 24 }], rows: out } };
  }

  /* ---- withdrawals */
  if (key === "withdrawals") {
    const rows = await db
      .select({ w: npWithdrawals, name: users.name, email: users.email, memberNo: npMembers.memberNo })
      .from(npWithdrawals)
      .innerJoin(users, eq(users.id, npWithdrawals.userId))
      .leftJoin(npMembers, eq(npMembers.userId, npWithdrawals.userId))
      .where(and(uid ? eq(npWithdrawals.userId, uid) : undefined, within(npWithdrawals.createdAt)))
      .orderBy(desc(npWithdrawals.createdAt))
      .limit(ROW_LIMIT);
    const addr = (enc: string) => { try { return decrypt(enc); } catch { return ""; } };
    if (scope === "user") {
      return { title: def.title, data: {
        columns: [{ header: "Requested on", type: "date", width: 20 }, { header: "Amount ($)", type: money }, { header: "Kept in Green Wallet ($)", type: money, width: 24 }, { header: "Kept for pool ($)", type: money, width: 18 }, { header: "You receive ($)", type: money }, { header: "Status", type: "text", width: 26 }, { header: "Paid on", type: "date", width: 20 }, { header: "Transaction id", type: "text", width: 46 }],
        rows: rows.map(({ w }) => [w.createdAt, Number(w.amount), Number(w.greenAmount), Number(w.poolAmount), Number(w.netAmount), WD_STATUS[w.status] ?? w.status, w.paidAt, w.paidTxId ?? ""]),
      } };
    }
    return { title: def.title, data: {
      columns: [{ header: "Requested on", type: "date", width: 20 }, { header: "Member no", type: "int" }, { header: "Member", type: "text", width: 24 }, { header: "Email", type: "text", width: 30 }, { header: "Amount ($)", type: money }, { header: "Green Wallet share ($)", type: money, width: 22 }, { header: "Pool share ($)", type: money }, { header: "To send ($)", type: money }, { header: "Status", type: "text", width: 26 }, { header: "Wallet address", type: "text", width: 46 }, { header: "Paid on", type: "date", width: 20 }, { header: "Transaction id", type: "text", width: 46 }],
      rows: rows.map(({ w, name, email, memberNo }) => [w.createdAt, memberNo ?? null, name, email, Number(w.amount), Number(w.greenAmount), Number(w.poolAmount), Number(w.netAmount), WD_STATUS[w.status] ?? w.status, addr(w.destination), w.paidAt, w.paidTxId ?? ""]),
    } };
  }

  /* ---- packages */
  if (key === "packages") {
    const rows = await db
      .select({ p: npPackages, name: users.name, email: users.email, memberNo: npMembers.memberNo })
      .from(npPackages)
      .innerJoin(users, eq(users.id, npPackages.userId))
      .leftJoin(npMembers, eq(npMembers.userId, npPackages.userId))
      .where(and(uid ? eq(npPackages.userId, uid) : undefined, within(npPackages.createdAt)))
      .orderBy(desc(npPackages.createdAt))
      .limit(ROW_LIMIT);
    if (scope === "user") {
      return { title: def.title, data: { columns: [{ header: "Date", type: "date", width: 20 }, { header: "Package ($)", type: money }, { header: "How it was paid", type: "text", width: 30 }], rows: rows.map(({ p }) => [p.createdAt, p.amount, SOURCE_NAME[p.source] ?? p.source]) } };
    }
    return { title: def.title, data: {
      columns: [{ header: "Date", type: "date", width: 20 }, { header: "Member no", type: "int" }, { header: "Member", type: "text", width: 24 }, { header: "Email", type: "text", width: 30 }, { header: "Package ($)", type: money }, { header: "How it was activated", type: "text", width: 30 }, { header: "Gateway payment id", type: "text", width: 34 }, { header: "Note", type: "text", width: 34 }],
      rows: rows.map(({ p, name, email, memberNo }) => [p.createdAt, memberNo ?? null, name, email, p.amount, SOURCE_NAME[p.source] ?? p.source, p.gatewayPaymentId ?? "", p.note ?? ""]),
    } };
  }

  /* ---- my team (user) */
  if (key === "team" && scope === "user") {
    const t = await loadDownline(userId!, 15, 20000);
    const out: Cell[][] = [];
    const walk = (n: NonNullable<typeof t.root>) => { for (const c of n.children) { out.push([c.depth, c.name, c.serial > 0 ? c.serial : null, new Date(c.joined), c.pkg, c.working ? "Yes" : "No"]); walk(c); } };
    if (t.root) walk(t.root);
    out.sort((a, b) => (a[0] as number) - (b[0] as number));
    return { title: def.title, data: { columns: [{ header: "Team level", type: "int" }, { header: "Name", type: "text", width: 26 }, { header: "Member no", type: "int" }, { header: "Joined", type: "date", width: 20 }, { header: "Package ($)", type: money }, { header: "Working member", type: "text", width: 16 }], rows: out } };
  }

  /* ---- all members (admin) */
  if (key === "members" && scope === "admin") {
    const rows = await db
      .select({ u: users, m: npMembers })
      .from(users)
      .leftJoin(npMembers, eq(npMembers.userId, users.id))
      .where(newPlanUserScope)
      .orderBy(asc(npMembers.memberNo), desc(users.createdAt))
      .limit(ROW_LIMIT);
    return { title: def.title, data: {
      columns: [{ header: "Member no", type: "int" }, { header: "Name", type: "text", width: 26 }, { header: "Email", type: "text", width: 32 }, { header: "Registered", type: "date", width: 20 }, { header: "Plan", type: "text", width: 14 }, { header: "Package ($)", type: money }, { header: "Earned so far ($)", type: money, width: 18 }, { header: "Earning limit ($)", type: money, width: 18 }, { header: "Withdrawable ($)", type: money, width: 18 }, { header: "Green Wallet ($)", type: money, width: 18 }, { header: "Reward step", type: "int" }, { header: "Working member", type: "text", width: 16 }, { header: "Frozen", type: "text" }],
      rows: rows.map(({ u, m }) => [m?.memberNo ?? null, u.name, u.email, u.createdAt, m && m.packageAmount > 0 ? "Started" : "Not started", m?.packageAmount ?? 0, Number(m?.earned ?? 0), m ? capLimit(m.packageAmount, m.isWorking, cfg.settings) : 0, Number(m?.incomeBalance ?? 0), Number(m?.greenBalance ?? 0), m?.rewardStep ?? 0, m?.isWorking ? "Yes" : "No", u.frozen ? "Yes" : "No"]),
    } };
  }

  /* ---- funds summary (admin) */
  if (key === "funds" && scope === "admin") {
    const [pk] = await db.select({ t: sql<string>`coalesce(sum(case when ${npPackages.source}='gateway' then ${npPackages.amount} else 0 end),0)`, bypass: sql<string>`coalesce(sum(case when ${npPackages.source} in ('admin','system') then ${npPackages.amount} else 0 end),0)`, green: sql<string>`coalesce(sum(case when ${npPackages.source}='green_wallet' then ${npPackages.amount} else 0 end),0)` }).from(npPackages);
    const wds = await db.select({ status: npWithdrawals.status, net: sql<string>`coalesce(sum(${npWithdrawals.netAmount}),0)`, n: sql<number>`count(*)::int` }).from(npWithdrawals).groupBy(npWithdrawals.status);
    const net = (s: string) => Number(wds.find((w) => w.status === s)?.net ?? 0);
    const [bal] = await db.select({ income: sql<string>`coalesce(sum(${npMembers.incomeBalance}),0)`, green: sql<string>`coalesce(sum(${npMembers.greenBalance}),0)` }).from(npMembers);
    const [held] = await db.select({ t: sql<string>`coalesce(sum(${npLedger.amount}),0)` }).from(npLedger).where(sql`${npLedger.releasedAt} is null`);
    const [pool] = await db.select().from(npPool).where(eq(npPool.id, 1));
    const netPct = 100 - cfg.settings.greenWalletPercent - cfg.settings.poolPercent;
    const received = Number(pk.t) + Number(pk.bypass), paidOut = net("paid"), onHand = received - paidOut;
    const queued = net("approved") + net("pending");
    const owed = ((Number(bal.income) + Number(held.t)) * netPct) / 100 + queued;
    const line = (a: string, b: number, c: string): Cell[] => [a, b, c];
    return { title: def.title, data: {
      columns: [{ header: "Item", type: "text", width: 38 }, { header: "Amount ($)", type: money, width: 18 }, { header: "What it means", type: "text", width: 70 }],
      rows: [
        line("Money received", received, "Gateway payments plus packages started by an admin after being paid outside the gateway"),
        line("  of which through the gateway", Number(pk.t), "Package payments that came in through the payment gateway"),
        line("  of which outside the gateway", Number(pk.bypass), "Packages started by an admin or the system, paid for outside the gateway"),
        line("Green Wallet top-ups", Number(pk.green), "Members' own recycled money. Not new money"),
        line("Paid out to members", paidOut, "Withdrawals marked paid (the amount actually sent)"),
        line("Funds on hand", onHand, "Money received minus paid out"),
        line("Approved or requested, not paid yet", queued, "To send for withdrawals already asked for"),
        line("Members' withdrawable balances", Number(bal.income), "Earned and already released to members"),
        line("Held until Monday payout", Number(held.t), "Earned but not yet released"),
        line(`Cash needed to settle all owed (${netPct}% of balances + held, plus requests)`, owed, "What you would send if everyone withdrew everything earned so far"),
        line(onHand - owed >= 0 ? "Surplus after owed" : "SHORTFALL after owed", onHand - owed, "Funds on hand minus cash needed"),
        line("Pool reserve", Number(pool?.balance ?? 0), "Fed by the pool share of approved withdrawals"),
        line("Green Wallet balances (locked)", Number(bal.green), "Members can only use these for package top-ups"),
      ],
    } };
  }
  return null;
}

/** Row count of a report without building it (so the page can list every report cheaply). */
export async function countReport(scope: "admin" | "user", key: string, range: Range, userId?: string): Promise<number> {
  const cfg = await loadConfig();
  const { lo, hi } = bounds(range, cfg.settings.timezone);
  const within = (col: AnyPgColumn) => and(lo ? gte(col, lo) : undefined, hi ? lt(col, hi) : undefined);
  const uid = scope === "user" ? userId! : null;
  const n = async (q: Promise<{ n: number }[]>) => Number((await q)[0]?.n ?? 0);
  switch (key) {
    case "income":
      return n(db.select({ n: sql<number>`count(*)::int` }).from(npLedger).where(and(inArray(npLedger.type, [...INCOME_TYPES]), uid ? eq(npLedger.userId, uid) : undefined, within(npLedger.createdAt))));
    case "income-summary": return INCOME_TYPES.length + 1;
    case "withdrawals":
      return n(db.select({ n: sql<number>`count(*)::int` }).from(npWithdrawals).where(and(uid ? eq(npWithdrawals.userId, uid) : undefined, within(npWithdrawals.createdAt))));
    case "packages":
      return n(db.select({ n: sql<number>`count(*)::int` }).from(npPackages).where(and(uid ? eq(npPackages.userId, uid) : undefined, within(npPackages.createdAt))));
    case "members": return n(db.select({ n: sql<number>`count(*)::int` }).from(users).where(newPlanUserScope));
    case "team": return (await loadDownline(userId!, 15, 20000)).total;
    case "funds": return 12;
    default: return 0;
  }
}

/* ------------------------------------------------------------------ Excel file */

export async function toWorkbook(title: string, data: ReportData, range: Range, who: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = wb.addWorksheet(title.slice(0, 30));
  ws.columns = data.columns.map((c) => ({ header: c.header, width: c.width ?? (c.type === "money" ? 16 : c.type === "int" ? 12 : 20) }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F2937" } };
  head.alignment = { vertical: "middle", wrapText: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const r of data.rows) ws.addRow(r);
  data.columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.type === "money") col.numFmt = '#,##0.00;[Red]-#,##0.00';
    if (c.type === "date") col.numFmt = "dd mmm yyyy hh:mm";
    if (c.type === "int") col.numFmt = "0";
  });
  if (data.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: data.columns.length } };
  const about = wb.addWorksheet("About");
  about.columns = [{ width: 22 }, { width: 60 }];
  about.addRows([
    ["Report", title],
    ["For", who],
    ["Period", range.from || range.to ? `${range.from ?? "start"} to ${range.to ?? "today"}` : "All time"],
    ["Rows", data.rows.length],
    ["Created", new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"],
  ]);
  about.getColumn(1).font = { bold: true };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const fileName = (scope: string, key: string) => `${scope}-${key}-${new Date().toISOString().slice(0, 10)}.xlsx`;
