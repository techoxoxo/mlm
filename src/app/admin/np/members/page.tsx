import { desc, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadConfig } from "@/lib/newPlan/core";
import { capLimit } from "@/lib/newPlan/rules";
import { Badge, Card, Table, money } from "../ui";

export const dynamic = "force-dynamic";
const { npMembers, users } = schema;

export default async function NpMembers() {
  const cfg = await loadConfig();
  const rows = await db
    .select({ m: npMembers, name: users.name, email: users.email, serial: npMembers.memberNo, frozen: users.frozen })
    .from(npMembers)
    .innerJoin(users, eq(users.id, npMembers.userId))
    .where(gt(npMembers.packageAmount, 0))
    .orderBy(desc(npMembers.createdAt))
    .limit(500);

  return (
    <Card title={`Members (${rows.length})`} hint="Everyone who has started a plan, with their package, earnings and balances.">
      <Table
        head={["Member", "Package", "Earned / cap", "Withdrawable", "Green", "Step", "Flags"]}
        rows={rows.map(({ m, name, email, serial, frozen }) => {
          const cap = capLimit(m.packageAmount, m.isWorking, cfg.settings);
          return [
            <div key="n"><b>{name}</b> <span style={{ color: "var(--faint)" }}>#{serial}</span><div style={{ color: "var(--faint)", fontSize: 12 }}>{email}</div></div>,
            money(m.packageAmount, 0),
            <span key="c" className="mono">{money(m.earned)} / {money(cap, 0)} <span style={{ color: "var(--faint)" }}>({Math.min(100, Math.round((Number(m.earned) / cap) * 100))}%)</span></span>,
            money(m.incomeBalance),
            money(m.greenBalance),
            m.rewardStep || "–",
            <span key="f" style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
              {m.isWorking && <Badge tone="good">working 5×</Badge>}
              {m.poolEligible && <Badge>pool</Badge>}
              {m.salaryPaused && <Badge tone="warn">salary paused</Badge>}
              {frozen && <Badge tone="bad">frozen</Badge>}
            </span>,
          ];
        })}
        empty="No members have bought a package yet"
      />
    </Card>
  );
}
