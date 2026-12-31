import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Badge, Card, Table, money } from "../ui";

export const dynamic = "force-dynamic";
const { npLedger, users } = schema;

export default async function NpIncome({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  const types = schema.npTxType.enumValues;
  const t = types.find((x) => x === type);
  const rows = await db
    .select({ l: npLedger, name: users.name, email: users.email })
    .from(npLedger)
    .innerJoin(users, eq(users.id, npLedger.userId))
    .where(t ? eq(npLedger.type, t) : undefined)
    .orderBy(desc(npLedger.createdAt))
    .limit(300);

  return (
    <Card title="Income ledger" hint="Every credit and debit in the new plan, newest first (last 300). Amounts are after the cap; the cut column shows what the cap removed.">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <Link href="/admin/np/income"><Badge tone={t ? "muted" : "good"}>all</Badge></Link>
        {types.map((x) => <Link key={x} href={`/admin/np/income?type=${x}`}><Badge tone={t === x ? "good" : "muted"}>{x.replace(/_/g, " ")}</Badge></Link>)}
      </div>
      <Table
        head={["When", "Member", "Type", "Amount", "Cut", "Status", "Note"]}
        rows={rows.map(({ l, name, email }) => [
          new Date(l.createdAt).toLocaleString(),
          <div key="m"><b>{name}</b><div style={{ color: "var(--faint)", fontSize: 12 }}>{email}</div></div>,
          l.type.replace(/_/g, " ") + (l.level ? ` · L${l.level}` : ""),
          <b key="a" style={{ color: Number(l.amount) < 0 ? "#ef4444" : undefined }}>{money(l.amount, 4)}</b>,
          Number(l.cut) > 0 ? money(l.cut, 4) : "–",
          l.releasedAt ? <Badge key="s" tone="good">paid</Badge> : <Badge key="s" tone="warn">pays {l.releaseOn}</Badge>,
          <span key="n" style={{ color: "var(--muted)" }}>{l.note}</span>,
        ])}
        empty="No income yet"
      />
    </Card>
  );
}
