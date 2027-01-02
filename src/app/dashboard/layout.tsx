import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { LiveRefresh } from "@/components/LiveRefresh";
import type { NavItem } from "@/components/SideNav";
import { getSession } from "@/lib/auth";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { ActivationPaymentScreen } from "@/components/ActivationPaymentScreen";
import { MockPaymentGate } from "@/components/MockPaymentGate";
import { loadConfig } from "@/lib/newPlan/core";
import { NpGuard } from "@/components/np/NpGuard";
import { isOldPlanOnly } from "@/lib/newPlan/scope";

const items: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: "dashboard" },
  { href: "/dashboard/wallet", label: "Wallet", icon: "wallet" },
  { href: "/dashboard/network", label: "My network", icon: "network" },
  { href: "/dashboard/referral", label: "Referrals", icon: "users" },
  { href: "/dashboard/matrix", label: "My matrix", icon: "tree" },
  { href: "/dashboard/royalty", label: "Royalty", icon: "gift" },
  { href: "/dashboard/roi-plan", label: "ROI Plan", icon: "growth" },
  { href: "/dashboard/transactions", label: "Transactions", icon: "receipt" },
  { href: "/dashboard/support", label: "Support", icon: "zap" },
  { href: "/dashboard/guide", label: "Operating Guide", icon: "guide" },
  { href: "/dashboard/security", label: "Security", icon: "settings" },
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, session.uid) });
  if (!user) redirect("/logout");
  // Frozen mid-session — kick them out immediately rather than waiting for
  // their session to expire naturally.
  if (user.frozen) redirect("/logout");

  const npCfg = await loadConfig().catch(() => null);
  const npOn = !!npCfg?.enabled;
  const npItem: NavItem = { href: "/dashboard/new-plan", label: "New plan", icon: "growth" };

  // New-plan members never pay the old activation fee, so they must not be
  // stuck on that screen. They get a menu limited to the new plan.
  if (npOn && user.role === "user" && !(await isOldPlanOnly(user.id))) {
    const npItems: NavItem[] = [
      npItem,
      { href: "/dashboard/new-plan/income", label: "Income", icon: "wallet" },
      { href: "/dashboard/new-plan/team", label: "My team", icon: "users" },
      { href: "/dashboard/new-plan/reports", label: "Reports", icon: "reports" },
      { href: "/dashboard/support", label: "Support", icon: "zap" },
      { href: "/dashboard/security", label: "Security", icon: "settings" },
    ];
    return (
      <MockPaymentGate>
        <AppShell items={npItems} title={`Welcome, ${user.name.split(" ")[0]}`} subtitle="Your new income plan">
          <LiveRefresh />
          <NpGuard allowed={npItems.map((i) => i.href)} home="/dashboard/new-plan" />
          {children}
        </AppShell>
      </MockPaymentGate>
    );
  }

  if (user.status === "registered") {
    return (
      <>
        <LiveRefresh />
        <ActivationPaymentScreen />
      </>
    );
  }

  return (
    <MockPaymentGate>
      <AppShell
        items={npOn && !(await isOldPlanOnly(user.id)) ? [items[0], npItem, ...items.slice(1)] : items}
        title={`Welcome back, ${user.name.split(" ")[0]}`}
        subtitle="Here's how your matrix is growing"
        badge={<span className="pill pill-green tnum">{user.pointsBalance.toLocaleString()} pts</span>}
      >
        <LiveRefresh />
        {children}
      </AppShell>
    </MockPaymentGate>
  );
}
