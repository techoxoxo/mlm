import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { loadDownline } from "@/lib/newPlan/tree";
import { LevelTable, TreeView } from "@/components/np/TreeView";

export const dynamic = "force-dynamic";

export default async function MyTeam() {
  const s = await getSession();
  if (!s) redirect("/login");
  const t = await loadDownline(s.uid, 15);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <section className="card" style={{ padding: 20 }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 16 }}>My team ({t.total})</h2>
        <p style={{ margin: "0 0 14px", fontSize: 12.5, color: "var(--faint)" }}>
          Everyone who joined under you, down to 15 levels. Level 1 are the people you invited yourself. ROI to ROI income is paid on these 15 levels. Click a name to open their team.
        </p>
        <LevelTable perLevel={t.perLevel} active={t.active} />
        {t.root && t.total > 0 ? <TreeView root={t.root} /> : <p style={{ color: "var(--faint)", margin: 0 }}>No one has joined under you yet. Share your invite link from the New plan page.</p>}
        {t.truncated && <p style={{ color: "#f59e0b", fontSize: 12.5 }}>Very large team: only the first 3,000 people are shown.</p>}
      </section>
    </div>
  );
}
