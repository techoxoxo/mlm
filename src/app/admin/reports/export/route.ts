import ExcelJS from "exceljs";
import { memberCode } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getIdPinPlanReport } from "@/lib/planReport";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NUM = "#,##0;[Red]-#,##0";

function header(ws: ExcelJS.Worksheet) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F2937" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

/**
 * Simple two-sheet report of the ID-PIN plan:
 *   Summary — money in, money out, left with us
 *   Members — per member: put in, took out
 * "Took out" is everything paid to the member (net of any house cut), so
 * Σ Put in − Σ Took out on the Members sheet equals "Left with us".
 */
export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return new Response("Forbidden", { status: 403 });
  }

  const { summary: s, members } = await getIdPinPlanReport();
  const moneyIn = members.reduce((a, m) => a + m.totalInvested, 0);
  const moneyOut = members.reduce((a, m) => a + m.netPayout, 0);
  const left = moneyIn - moneyOut;

  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  /* Sheet 1: Summary */
  const sum = wb.addWorksheet("Summary");
  sum.columns = [
    { header: "ID-PIN plan", key: "label", width: 28 },
    { header: "Amount (USDT)", key: "value", width: 18 },
  ];
  header(sum);
  const add = (label: string, value: number, bold = false) => {
    const r = sum.addRow({ label, value });
    r.getCell("value").numFmt = NUM;
    if (bold) r.font = { bold: true, size: 12 };
  };
  add("Money in", moneyIn);
  add("Money out", moneyOut);
  add("Left with us", left, true);
  sum.addRow([]);
  const royaltyOwed = s.royaltyPoolHeld + s.royaltyReserveHeld;
  if (royaltyOwed > 0) {
    const note = sum.addRow({ label: `Note: ${royaltyOwed.toLocaleString("en-US")} of this is royalty still owed to members` });
    note.font = { italic: true, color: { argb: "FF6B7280" } };
  }

  /* Sheet 2: Members */
  const mem = wb.addWorksheet("Members");
  mem.columns = [
    { header: "Member", key: "code", width: 14 },
    { header: "Name", key: "name", width: 26 },
    { header: "Put in", key: "putIn", width: 14 },
    { header: "Took out", key: "tookOut", width: 14 },
  ];
  header(mem);
  for (const m of members) {
    mem.addRow({ code: memberCode(m.serialNo), name: m.name, putIn: m.totalInvested, tookOut: m.netPayout });
  }
  const last = members.length + 1;
  const total = mem.addRow({
    code: "TOTAL",
    putIn: members.length ? { formula: `SUM(C2:C${last})`, result: moneyIn } : 0,
    tookOut: members.length ? { formula: `SUM(D2:D${last})`, result: moneyOut } : 0,
  });
  total.font = { bold: true };
  mem.getColumn("putIn").numFmt = NUM;
  mem.getColumn("tookOut").numFmt = NUM;

  const buffer = await wb.xlsx.writeBuffer();
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="id-pin-plan-report-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
