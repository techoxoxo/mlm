import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { decrypt } from "@/lib/crypto";
import { MasterButton } from "@/components/MasterConfirm";
import { approveNpWithdrawalAction, markNpWithdrawalPaidAction, rejectNpWithdrawalAction } from "@/app/actions/adminNp";
import { Advanced, Badge, Card, Table, money, stack } from "../ui";

export const dynamic = "force-dynamic";
const { npWithdrawals, users } = schema;

function address(enc: string) {
  try { return decrypt(enc); } catch { return "(could not decrypt)"; }
}

export default async function NpWithdrawals() {
  const rows = await db
    .select({ w: npWithdrawals, name: users.name, email: users.email })
    .from(npWithdrawals)
    .innerJoin(users, eq(users.id, npWithdrawals.userId))
    .orderBy(desc(npWithdrawals.createdAt))
    .limit(300);
  const tone = { pending: "warn", approved: "good", paid: "muted", rejected: "bad" } as const;

  const header = ["Member", "Requested", "Net to pay", "Green / Pool", "Address", "Pay on", "Status", "Transaction id", "Actions"];
  const toRow = ({ w, name, email }: (typeof rows)[number]) => [
    <div key="m"><b>{name}</b><div style={{ color: "var(--faint)", fontSize: 12 }}>{email}</div></div>,
    money(w.amount),
    <b key="n">{money(w.netAmount)}</b>,
    `${money(w.greenAmount)} / ${money(w.poolAmount)}`,
    <code key="a" style={{ fontSize: 12, wordBreak: "break-all" }}>{address(w.destination)}</code>,
    w.payoutOn,
    <Badge key="s" tone={tone[w.status]}>{w.status === "pending" ? "needs approval" : w.status === "approved" ? "approved, pay now" : w.status}</Badge>,
    w.paidTxId ? <code key="t" style={{ fontSize: 12, wordBreak: "break-all" }}>{w.paidTxId}</code> : "–",
    <span key="x" style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
      {w.status === "pending" && <MasterButton small label="Approve" action={approveNpWithdrawalAction.bind(null, w.id)} />}
      {w.status === "approved" && <MasterButton
          small label="Mark as paid" askNote="Transaction id"
          action={async (pw: string, txId?: string) => { "use server"; return markNpWithdrawalPaidAction(w.id, txId ?? "", pw); }}
        />}
      {w.status === "pending" && (
        <MasterButton
          small danger label="Reject" askNote="Reason"
          action={async (pw: string, note?: string) => { "use server"; return rejectNpWithdrawalAction(w.id, note ?? "", pw); }}
        />
      )}
    </span>,
  ];
  const open = rows.filter((r) => r.w.status === "pending" || r.w.status === "approved");
  const done = rows.filter((r) => r.w.status === "paid" || r.w.status === "rejected");

  return (
    <div style={stack}>
      <Card title="To do" hint="Three steps: 1) Approve the request. 2) Send the “Net to pay” amount in USDT (BEP-20) to the address shown. 3) Come back, paste the transaction id of that transfer and press “Mark as paid” (the id is required; approving needs nothing extra). If something is wrong, press Reject and give a reason: the member gets the full amount back.">
        <Table head={header} rows={open.map(toRow)} empty="✓ Nothing waiting. All requests are done." />
      </Card>
      <Advanced title={`Finished requests (${done.length})`}>
        <Table head={header} rows={done.map(toRow)} empty="No finished requests yet" />
      </Advanced>
    </div>
  );
}
