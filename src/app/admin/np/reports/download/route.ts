import { getSession } from "@/lib/auth";
import { fileName, parseRange, runReport, toWorkbook } from "@/lib/newPlan/reports";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s || s.role !== "admin") return new Response("Forbidden", { status: 403 });
  const u = new URL(req.url);
  const key = u.searchParams.get("report") ?? "";
  const range = parseRange(u.searchParams.get("from") ?? undefined, u.searchParams.get("to") ?? undefined);
  const out = await runReport("admin", key, range);
  if (!out) return new Response("Unknown report", { status: 404 });
  const buf = await toWorkbook(out.title, out.data, range, "Admin");
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName("admin", key)}"`,
      "Cache-Control": "no-store",
    },
  });
}
