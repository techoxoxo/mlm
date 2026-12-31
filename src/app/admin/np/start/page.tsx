import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadConfig } from "@/lib/newPlan/core";
import { newPlanUserScope } from "@/lib/newPlan/scope";
import StartPlanForm from "@/components/np/StartPlanForm";
import { Card, Table } from "../ui";

export const dynamic = "force-dynamic";
const { npMembers, users } = schema;

export default async function StartPlan({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const term = (q ?? "").trim().slice(0, 80);
  const cfg = await loadConfig();
  const s = cfg.settings;
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, serial: users.serialNo, frozen: users.frozen, joined: users.createdAt })
    .from(users)
    .leftJoin(npMembers, eq(npMembers.userId, users.id))
    .where(
      and(
        newPlanUserScope,
        sql`coalesce(${npMembers.packageAmount}, 0) = 0`,
        term ? or(ilike(users.name, `%${term}%`), ilike(users.email, `%${term}%`)) : undefined,
      ),
    )
    .orderBy(desc(users.createdAt))
    .limit(200);

  return (
    <Card
      title={`Members without a plan (${rows.length})`}
      hint={`Only accounts with no plan are listed. Delete removes an account for good, and is refused if anyone joined under it or it holds a package or payment. These people registered but have not bought a package. Pick an amount (${s.minPackage} to ${s.maxPackage}, in steps of ${s.packageStep}) and start their plan. Starting a plan counts as new business and pays their sponsor's direct income, so only do it once you have received the payment.`}
    >
      <form style={{ marginBottom: 14, display: "flex", gap: 8 }}>
        <input className="input" name="q" defaultValue={term} placeholder="Search name or email" style={{ maxWidth: 280 }} />
        <button className="btn" type="submit">Search</button>
      </form>
      <Table
        head={["Member", "Joined", "Start plan or delete"]}
        rows={rows.map((u) => [
          <div key="n"><b>{u.name}</b> <span style={{ color: "var(--faint)" }}>#{u.serial}</span><div style={{ color: "var(--faint)", fontSize: 12 }}>{u.email}</div></div>,
          u.joined ? new Date(u.joined).toLocaleDateString() : "–",
          <StartPlanForm frozen={u.frozen} key="s" userId={u.id} min={s.minPackage} max={s.maxPackage} step={s.packageStep} />,
        ])}
        empty="Everyone who registered has already started a plan"
      />
    </Card>
  );
}
