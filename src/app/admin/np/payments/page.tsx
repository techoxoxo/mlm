import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { newPlanUserScope } from "@/lib/newPlan/scope";
import { Badge, Card, Table, money, stack } from "../ui";

export const dynamic = "force-dynamic";
const { cryptoTransactions: ct, users, npPackages } = schema;

const tone = (s: string) => (s === "completed" ? "good" : s === "pending" ? "warn" : "bad") as "good" | "warn" | "bad";

export default async function NpPayments() {
  const pays = await db
    .select({ id: ct.id, status: ct.status, usdt: ct.amountUsdt, pkg: ct.amountPoints, pid: ct.paymentId, at: ct.createdAt, name: users.name, serial: users.serialNo })
    .from(ct)
    .innerJoin(users, eq(users.id, ct.userId))
    .where(and(eq(ct.type, "deposit"), newPlanUserScope))
    .orderBy(desc(ct.createdAt))
    .limit(300);
  const pkgs = await db
    .select({ amount: npPackages.amount, at: npPackages.createdAt, name: users.name, serial: users.serialNo })
    .from(npPackages)
    .innerJoin(users, eq(users.id, npPackages.userId))
    .orderBy(desc(npPackages.createdAt))
    .limit(300);

  return (
    <div style={stack}>
      <Card title={`Package payments (${pays.length})`} hint="Gateway payments made by new-plan members to buy a package. Withdrawals are on the Withdrawals page.">
        <Table
          head={["When", "Member", "Package", "USDT to pay", "Status", "Payment id"]}
          rows={pays.map((p) => [
            new Date(p.at).toLocaleString(),
            <span key="m"><b>{p.name}</b> <span style={{ color: "var(--faint)" }}>#{p.serial}</span></span>,
            money(p.pkg, 0),
            <span key="u" className="mono">{Number(p.usdt).toFixed(4)}</span>,
            <Badge key="s" tone={tone(p.status)}>{p.status}</Badge>,
            <span key="i" className="mono" style={{ fontSize: 12 }}>{p.pid ?? "–"}</span>,
          ])}
          empty="No package payments yet"
        />
      </Card>
      <Card title={`Packages opened (${pkgs.length})`} hint="Every package or top-up that was actually credited, whether paid through the site, started by an admin, or topped up from the Green Wallet.">
        <Table
          head={["When", "Member", "Amount"]}
          rows={pkgs.map((p) => [new Date(p.at).toLocaleString(), <span key="m"><b>{p.name}</b> <span style={{ color: "var(--faint)" }}>#{p.serial}</span></span>, money(p.amount, 0)])}
          empty="No packages yet"
        />
      </Card>
    </div>
  );
}
