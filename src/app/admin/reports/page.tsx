import { desc, eq } from "drizzle-orm";
import { FileSpreadsheet } from "lucide-react";
import { db, schema } from "@/db";
import { ReportsManager } from "@/components/ReportsManager";
import { IdPinPlanReport } from "@/components/IdPinPlanReport";
import { getIdPinPlanReport } from "@/lib/planReport";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const [allTxs, plan] = await Promise.all([
    db
      .select({
        id: schema.transactions.id,
        points: schema.transactions.points,
        balanceAfter: schema.transactions.balanceAfter,
        type: schema.transactions.type,
        note: schema.transactions.note,
        createdAt: schema.transactions.createdAt,
        userName: schema.users.name,
        userSerial: schema.users.serialNo,
      })
      .from(schema.transactions)
      .innerJoin(schema.users, eq(schema.users.id, schema.transactions.userId))
      .orderBy(desc(schema.transactions.createdAt))
      .limit(2000),
    getIdPinPlanReport(),
  ]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
      <div className="card" style={{ padding: "18px 22px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, marginRight: "auto" }}>Reports</h3>
        <a
          href="/admin/reports/export"
          download
          className="btn btn-primary"
          style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13.5, textDecoration: "none" }}
        >
          <FileSpreadsheet size={16} />
          Download Excel
        </a>
      </div>

      <IdPinPlanReport summary={plan.summary} members={plan.members} />

      <div>
        <h3 style={{ margin: "0 0 12px", fontSize: 17, fontWeight: 700 }}>Transaction log</h3>
        <ReportsManager initialTransactions={allTxs} />
      </div>
    </div>
  );
}
