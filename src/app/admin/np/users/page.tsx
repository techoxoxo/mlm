import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { newPlanUserScope } from "@/lib/newPlan/scope";
import { Badge, Card, Table, money } from "../ui";

export const dynamic = "force-dynamic";
const { npMembers, users } = schema;

export default async function NpUsers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const term = ((await searchParams).q ?? "").trim().slice(0, 80);
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, serial: npMembers.memberNo, code: users.referralCode, frozen: users.frozen, joined: users.createdAt, m: npMembers })
    .from(users)
    .leftJoin(npMembers, eq(npMembers.userId, users.id))
    .where(and(newPlanUserScope, term ? or(ilike(users.name, `%${term}%`), ilike(users.email, `%${term}%`), ilike(users.referralCode, `%${term}%`)) : undefined))
    .orderBy(desc(users.createdAt))
    .limit(500);

  return (
    <Card title={`Users (${rows.length})`} hint="Everyone on the new plan, including people who registered but have not started a plan yet. Old-plan members are not shown here (see Old plans).">
      <form style={{ marginBottom: 14, display: "flex", gap: 8 }}>
        <input className="input" name="q" defaultValue={term} placeholder="Search name, email or referral code" style={{ maxWidth: 300 }} />
        <button className="btn" type="submit">Search</button>
      </form>
      <Table
        head={["Member", "Referral code", "Joined", "Plan", "Package", "Earned", "Withdrawable"]}
        rows={rows.map((u) => [
          <div key="n"><b>{u.name}</b> <span style={{ color: "var(--faint)" }}>{u.serial ? `#${u.serial}` : ""}</span><div style={{ color: "var(--faint)", fontSize: 12 }}>{u.email}</div></div>,
          <span key="c" className="mono">{u.code}</span>,
          u.joined ? new Date(u.joined).toLocaleDateString() : "–",
          <span key="p" style={{ display: "inline-flex", gap: 6 }}>
            {u.m && u.m.packageAmount > 0 ? <Badge tone="good">started</Badge> : <Badge tone="warn">not started</Badge>}
            {u.frozen && <Badge tone="bad">frozen</Badge>}
          </span>,
          u.m ? money(u.m.packageAmount, 0) : "–",
          u.m ? money(u.m.earned) : "–",
          u.m ? money(u.m.incomeBalance) : "–",
        ])}
        empty="No users yet"
      />
    </Card>
  );
}
