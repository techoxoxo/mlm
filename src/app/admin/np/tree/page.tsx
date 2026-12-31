import { and, asc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import Link from "next/link";
import { db, schema } from "@/db";
import { loadDownline } from "@/lib/newPlan/tree";
import { newPlanUserScope } from "@/lib/newPlan/scope";
import { LevelTable, TreeView } from "@/components/np/TreeView";
import { Card, stack } from "../ui";

export const dynamic = "force-dynamic";
const { users } = schema;

export default async function AdminTree({ searchParams }: { searchParams: Promise<{ q?: string; root?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const rootId = /^[0-9a-f-]{36}$/i.test(sp.root ?? "") ? sp.root! : null;

  // starting points: top of every tree (no sponsor), or search results
  const picks = await db
    .select({ id: users.id, name: users.name, email: users.email, serial: users.serialNo, code: users.referralCode })
    .from(users)
    .where(and(newPlanUserScope, q ? or(ilike(users.name, `%${q}%`), ilike(users.email, `%${q}%`), ilike(users.referralCode, `%${q}%`)) : isNull(users.sponsorId)))
    .orderBy(asc(users.serialNo))
    .limit(30);

  const t = rootId ? await loadDownline(rootId, 15) : null;
  const [info] = rootId ? await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, rootId)) : [];
  void sql;

  return (
    <div style={stack}>
      <Card title="Team tree" hint="See who sponsored whom, level by level. Search for a member, or start from the top of a tree, then click names to open their teams.">
        <form style={{ marginBottom: 12, display: "flex", gap: 8 }}>
          <input className="input" name="q" defaultValue={q} placeholder="Search name, email or referral code" style={{ maxWidth: 300 }} />
          <button className="btn" type="submit">Search</button>
        </form>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {picks.map((p) => (
            <Link key={p.id} href={`/admin/np/tree?root=${p.id}`} className="btn" style={{ fontSize: 12.5, padding: "5px 12px", borderColor: p.id === rootId ? "var(--gold-bright)" : undefined }}>
              {p.name} <span style={{ color: "var(--faint)" }}>#{p.serial}</span>
            </Link>
          ))}
          {!picks.length && <span style={{ color: "var(--faint)", fontSize: 13 }}>No match</span>}
        </div>
      </Card>
      {t?.root && (
        <Card title={`${info?.name ?? "Member"}: ${t.total} people below`} hint={info?.email}>
          <LevelTable perLevel={t.perLevel} active={t.active} />
          <TreeView root={t.root} />
          {t.truncated && <p style={{ color: "#f59e0b", fontSize: 12.5 }}>Very large team: only the first 3,000 people are shown.</p>}
        </Card>
      )}
    </div>
  );
}
