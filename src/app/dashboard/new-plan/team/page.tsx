import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { isOldPlanOnly } from "@/lib/newPlan/scope";
import { loadDownline } from "@/lib/newPlan/tree";
import { LevelTable, TreeView } from "@/components/np/TreeView";
import { Crumbs, Legend, TreeChart, findNode, pathTo } from "@/components/np/TreeChart";

export const dynamic = "force-dynamic";

export default async function MyTeam({ searchParams }: { searchParams: Promise<{ view?: string; focus?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (await isOldPlanOnly(s.uid)) redirect("/dashboard");
  const sp = await searchParams;
  const list = sp.view === "list";
  const t = await loadDownline(s.uid, 15);
  // only people inside your own team can be opened
  const focus = t.root ? (sp.focus && findNode(t.root, sp.focus)) || t.root : null;
  const hrefFor = (id: string) => `/dashboard/new-plan/team?focus=${id}`;
  const tab = (active: boolean): React.CSSProperties => ({ padding: "6px 14px", borderRadius: 999, fontSize: 13, fontWeight: 700, border: "1px solid var(--border)", background: active ? "var(--gold-bright)" : "transparent", color: active ? "#1a1204" : "inherit" });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <section className="card" style={{ padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: "0 0 4px", fontSize: 16 }}>My team ({t.total})</h2>
            <p style={{ margin: "0 0 14px", fontSize: 12.5, color: "var(--faint)", maxWidth: 620 }}>
              Everyone who joined under you, down to 15 levels. Level 1 are the people you invited yourself. ROI to ROI income is paid on these 15 levels.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Link href="/dashboard/new-plan/team" style={tab(!list)}>Chart</Link>
            <Link href="/dashboard/new-plan/team?view=list" style={tab(list)}>List</Link>
          </div>
        </div>
        <LevelTable perLevel={t.perLevel} active={t.active} />
        {!t.root || t.total === 0 ? (
          <p style={{ color: "var(--faint)", margin: 0 }}>No one has joined under you yet. Share your invite link from the New plan page.</p>
        ) : list ? (
          <TreeView root={t.root} />
        ) : (
          <>
            <Legend />
            <Crumbs path={focus ? pathTo(t.root, focus.id) ?? [] : []} hrefFor={hrefFor} />
            {focus && <TreeChart focus={focus} levels={3} hrefFor={hrefFor} />}
          </>
        )}
        {t.truncated && <p style={{ color: "#f59e0b", fontSize: 12.5 }}>Very large team: only the first 3,000 people are shown.</p>}
      </section>
    </div>
  );
}
