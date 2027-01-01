import { sql } from "drizzle-orm";
import { db } from "@/db";

export type TreeNode = {
  id: string; name: string; email?: string | null; serial: number; sponsorId: string | null; depth: number;
  pkg: number; working: boolean; step: number; joined: string; frozen: boolean; children: TreeNode[];
};

/** Everything below `rootId` (the sponsor tree), down to `maxDepth` levels, capped at `limit` people. */
export async function loadDownline(rootId: string, maxDepth = 15, limit = 3000, withEmail = false) {
  const res = await db.execute(sql`
    WITH RECURSIVE t AS (
      SELECT id, 0 AS depth FROM users WHERE id = ${rootId}
      UNION ALL
      SELECT u.id, t.depth + 1 FROM users u JOIN t ON u.sponsor_id = t.id WHERE t.depth < ${maxDepth}
    )
    SELECT u.id, u.name, ${withEmail ? sql`u.email` : sql`NULL`} AS email, COALESCE(m.member_no, 0) AS serial, u.sponsor_id AS "sponsorId", t.depth, u.frozen, u.created_at AS joined,
           COALESCE(m.package_amount, 0)::int AS pkg, COALESCE(m.is_working, false) AS working, COALESCE(m.reward_step, 0)::int AS step
    FROM t JOIN users u ON u.id = t.id LEFT JOIN np_members m ON m.user_id = u.id
    ORDER BY t.depth, u.created_at
    LIMIT ${limit + 1}`);
  const rows = res.rows as unknown as (Omit<TreeNode, "children" | "joined"> & { joined: Date | string })[];
  const truncated = rows.length > limit;
  const nodes = new Map<string, TreeNode>();
  let root: TreeNode | null = null;
  for (const r of rows.slice(0, limit)) {
    const n: TreeNode = { ...r, email: withEmail ? (r.email ?? null) : undefined, serial: Number(r.serial), depth: Number(r.depth), joined: new Date(r.joined).toISOString(), children: [] };
    nodes.set(n.id, n);
    if (n.id === rootId) root = n;
    else nodes.get(n.sponsorId ?? "")?.children.push(n);
  }
  const perLevel: number[] = [];
  const active: number[] = [];
  for (const n of nodes.values()) if (n.depth > 0) { perLevel[n.depth - 1] = (perLevel[n.depth - 1] ?? 0) + 1; if (n.pkg > 0) active[n.depth - 1] = (active[n.depth - 1] ?? 0) + 1; }
  return { root, total: Math.max(0, nodes.size - 1), perLevel, active, truncated };
}
