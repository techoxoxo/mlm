import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";

const { users, npMembers, npLedger } = schema;

/** The eight incomes, in the order members see them. */
export const INCOME_TYPES = ["spin_roi", "level_income", "direct_income", "salary", "royalty", "reward", "pool", "bonanza"] as const;
export type IncomeType = (typeof INCOME_TYPES)[number];
export const PAGE_SIZE = 25;

export function isIncomeType(t: string | undefined): t is IncomeType {
  return !!t && (INCOME_TYPES as readonly string[]).includes(t);
}

export async function getIncomeReport(userId: string, type: IncomeType | null, page: number) {
  const sums = await db
    .select({
      type: npLedger.type,
      total: sql<string>`coalesce(sum(${npLedger.amount}), 0)`,
      paid: sql<string>`coalesce(sum(case when ${npLedger.releasedAt} is not null then ${npLedger.amount} else 0 end), 0)`,
      held: sql<string>`coalesce(sum(case when ${npLedger.releasedAt} is null then ${npLedger.amount} else 0 end), 0)`,
      n: sql<number>`count(*)::int`,
      last: sql<string | null>`max(${npLedger.createdAt})`,
    })
    .from(npLedger)
    .where(and(eq(npLedger.userId, userId), inArray(npLedger.type, [...INCOME_TYPES])))
    .groupBy(npLedger.type);
  const byType = new Map(sums.map((r) => [r.type as string, r]));
  const cards = INCOME_TYPES.map((t) => {
    const r = byType.get(t);
    return { type: t, total: Number(r?.total ?? 0), paid: Number(r?.paid ?? 0), held: Number(r?.held ?? 0), count: r?.n ?? 0, last: r?.last ? new Date(r.last) : null };
  });

  const where = and(eq(npLedger.userId, userId), type ? eq(npLedger.type, type) : inArray(npLedger.type, [...INCOME_TYPES]));
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(npLedger).where(where);
  const rows = await db
    .select({ r: npLedger, cpName: users.name, cpSerial: npMembers.memberNo })
    .from(npLedger)
    .leftJoin(users, eq(users.id, npLedger.counterpartyId))
    .leftJoin(npMembers, eq(npMembers.userId, npLedger.counterpartyId))
    .where(where)
    .orderBy(desc(npLedger.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  return {
    cards,
    total: cards.reduce((a, c) => a + c.total, 0),
    paid: cards.reduce((a, c) => a + c.paid, 0),
    held: cards.reduce((a, c) => a + c.held, 0),
    count: n,
    rows: rows.map((x) => ({ ...x.r, cpName: x.cpName ?? null, cpSerial: x.cpSerial ?? null })),
  };
}
