import { desc, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadConfig } from "@/lib/newPlan/core";
import { capLimit } from "@/lib/newPlan/rules";
import { MasterButton } from "@/components/MasterConfirm";
import { setPoolEligibleAction, setSalaryPausedAction } from "@/app/actions/adminNp";
import { Badge, Card, Table, money } from "../ui";

export const dynamic = "force-dynamic";
const { npMembers, users } = schema;

export default async function NpMembers() {
  const cfg = await loadConfig();
  const rows = await db
    .select({ m: npMembers, name: users.name, email: users.email, serial: users.serialNo, frozen: users.frozen })
    .from(npMembers)
    .innerJoin(users, eq(users.id, npMembers.userId))
    .where(gt(npMembers.packageAmount, 0))
    .orderBy(desc(npMembers.createdAt))
    .limit(500);

  return (
    <Card title={`Members (${rows.length})`} hint="Pause salary and royalty for a member while the company's new-business condition is applied by hand. Pool qualification can be set manually, for example for the Level 15 rule.">
      <Table
        head={["Member", "Package", "Earned / cap", "Withdrawable", "Green", "Step", "Flags", "Actions"]}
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
            <span key="a" style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
              <MasterButton small label={m.salaryPaused ? "Resume salary" : "Pause salary"} action={setSalaryPausedAction.bind(null, m.userId, !m.salaryPaused)} />
              <MasterButton small label={m.poolEligible ? "Remove from pool" : "Add to pool"} action={setPoolEligibleAction.bind(null, m.userId, !m.poolEligible)} />
            </span>,
          ];
        })}
        empty="No members have bought a package yet"
      />
    </Card>
  );
}
