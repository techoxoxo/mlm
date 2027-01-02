import { getSession } from "@/lib/auth";
import { isOldPlanOnly } from "@/lib/newPlan/scope";
import { fileName, parseRange, runReport, toWorkbook } from "@/lib/newPlan/reports";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A member can only ever download their own data: the user id comes from the session, never from the URL. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Please log in", { status: 401 });
  if (await isOldPlanOnly(s.uid)) return new Response("Not available", { status: 403 });
  const u = new URL(req.url);
  const key = u.searchParams.get("report") ?? "";
  const range = parseRange(u.searchParams.get("from") ?? undefined, u.searchParams.get("to") ?? undefined);
  const out = await runReport("user", key, range, s.uid);
  if (!out) return new Response("Unknown report", { status: 404 });
  const buf = await toWorkbook(out.title, out.data, range, "Member");
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName("my", key)}"`,
      "Cache-Control": "no-store",
    },
  });
}
