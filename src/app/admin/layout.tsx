import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/AdminShell";
import { getSession } from "@/lib/auth";
import { ADMIN_PLAN_COOKIE, isMode } from "@/lib/adminPlan";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "admin") redirect("/dashboard");

  const saved = (await cookies()).get(ADMIN_PLAN_COOKIE)?.value;
  return <AdminShell initialMode={isMode(saved) && saved !== "all" ? saved : "new"}>{children}</AdminShell>;
}
