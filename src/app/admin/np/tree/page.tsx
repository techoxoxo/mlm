import { and, asc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import Link from "next/link";
import { db, schema } from "@/db";
import { loadDownline } from "@/lib/newPlan/tree";
import { newPlanUserScope } from "@/lib/newPlan/scope";
import { LevelTable, TreeView } from "@/components/np/TreeView";
import { Crumbs, Legend, TreeChart, findNode, pathTo } from "@/components/np/TreeChart";
import { Card, stack } from "../ui";

export const dynamic = "force-dynamic";
const { users, npMembers } = schema;

export default async function AdminTree({ searchParams }: { searchParams: Promise<{ q?: string; root?: string; focus?: string; view?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const rootParam = /^[0-9a-f-]{36}$/i.test(sp.root ?? "") ? sp.root! : null;

  // starting points: top of every tree (no sponsor), or search results
  const picks = await db
    .select({ id: users.id, name: users.name, email: users.email, serial: npMembers.memberNo, code: users.referralCode })
    .from(users)
    .leftJoin(npMembers, eq(npMembers.userId, users.id))
    .where(and(newPlanUserScope, q ? or(ilike(users.name, `%${q}%`), ilike(users.email, `%${q}%`), ilike(users.referralCode, `%${q}%`)) : isNull(users.sponsorId)))
    .orderBy(asc(npMembers.memberNo))
    .limit(30);

  // nothing chosen yet: open the first tree straight away instead of waiting for a click
  const rootId = rootParam ?? (picks.length === 1 || !q ? picks[0]?.id ?? null : null);
  const list = sp.view === "list";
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
              {p.name} <span style={{ color: "var(--faint)" }}>{p.serial ? `#${p.serial}` : ""}</span>
            </Link>
          ))}
          {!picks.length && <span style={{ color: "var(--faint)", fontSize: 13 }}>No match</span>}
        </div>
      </Card>
      {t?.root && (
        <Card title={`${info?.name ?? "Member"}: ${t.total} people below`} hint={info?.email}>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            {[["Chart", ""], ["List", "&view=list"]].map(([label, q2]) => (
              <Link key={label} href={`/admin/np/tree?root=${rootId}${q2}`} className="btn" style={{ padding: "5px 14px", fontSize: 13, background: (label === "List") === list ? "var(--gold-bright)" : undefined, color: (label === "List") === list ? "#1a1204" : undefined }}>{label}</Link>
            ))}
          </div>
          <LevelTable perLevel={t.perLevel} active={t.active} />
          {list ? <TreeView root={t.root} /> : (() => {
            const focus = (sp.focus && findNode(t.root!, sp.focus)) || t.root!;
            const hrefFor = (id: string) => `/admin/np/tree?root=${rootId}&focus=${id}`;
            return (<><Legend /><Crumbs path={pathTo(t.root!, focus.id) ?? []} hrefFor={hrefFor} /><TreeChart focus={focus} levels={3} hrefFor={hrefFor} /></>);
          })()}
          {t.truncated && <p style={{ color: "#f59e0b", fontSize: 12.5 }}>Very large team: only the first 3,000 people are shown.</p>}
        </Card>
      )}
    </div>
  );
}
