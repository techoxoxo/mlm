import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { isOldPlanOnly } from "@/lib/newPlan/scope";
import { loadConfig } from "@/lib/newPlan/core";
import { dateKey } from "@/lib/newPlan/rules";
import { USER_REPORTS, countReport, parseRange, runReport } from "@/lib/newPlan/reports";
import { PAGE_SIZES, ReportsPanel } from "@/components/np/ReportsPanel";

export const dynamic = "force-dynamic";

export default async function MemberReports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; open?: string; page?: string; size?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (await isOldPlanOnly(s.uid)) redirect("/dashboard");
  const sp = await searchParams;
  const range = parseRange(sp.from, sp.to);
  const cfg = await loadConfig();
  const counts = Object.fromEntries(await Promise.all(USER_REPORTS.map(async (d) => [d.key, await countReport("user", d.key, range, s.uid)] as const)));
  const def = USER_REPORTS.find((d) => d.key === sp.open);
  const out = def ? await runReport("user", def.key, range, s.uid) : null;
  const size = PAGE_SIZES.includes(Number(sp.size)) ? Number(sp.size) : 25;
  const open = def && out ? { key: def.key, data: out.data, page: Math.max(1, Number(sp.page) || 1), size } : null;
  return <ReportsPanel base="/dashboard/new-plan/reports" defs={USER_REPORTS} counts={counts} open={open} range={range} today={dateKey(new Date(), cfg.settings.timezone)} />;
}
