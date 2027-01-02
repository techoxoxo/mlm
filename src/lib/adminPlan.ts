import type { NavItem } from "@/components/SideNav";

/** Which plan the admin panel is showing. "all" is the common dashboard across every plan. */
export type AdminPlanMode = "all" | "old" | "new";
export const ADMIN_PLAN_COOKIE = "admin_plan_mode";

export const MODE_HOME: Record<AdminPlanMode, string> = { all: "/admin/all", old: "/admin", new: "/admin/np" };

export const MODE_META: Record<AdminPlanMode, { label: string; title: string; subtitle: string }> = {
  all: { label: "All plans", title: "Common dashboard", subtitle: "Every plan at a glance" },
  old: { label: "Old plans", title: "Old plans", subtitle: "Slabs, royalty and the ROI plan (existing members only)" },
  new: { label: "New plan", title: "Admin", subtitle: "Everything for the new income plan" },
};

export const NAV: Record<AdminPlanMode, NavItem[]> = {
  all: [
    { href: "/admin/all", label: "Common dashboard", icon: "dashboard" },
    { href: "/admin/users", label: "Users", icon: "users" },
    { href: "/admin/payments", label: "Payments", icon: "wallet" },
    { href: "/admin/referrals", label: "Referrals", icon: "users" },
    { href: "/admin/reports", label: "Reports", icon: "receipt" },
    { href: "/admin/queue", label: "Queue", icon: "queue" },
    { href: "/admin/support", label: "Support Tickets", icon: "zap" },
  ],
  old: [
    { href: "/admin", label: "Overview", icon: "dashboard" },
    { href: "/admin/slabs", label: "Slabs", icon: "layers" },
    { href: "/admin/settings", label: "Distribution", icon: "settings" },
    { href: "/admin/royalty", label: "Royalty", icon: "gift" },
    { href: "/admin/roi-plan", label: "ROI Plan", icon: "growth" },
    { href: "/admin/matrix", label: "Matrix", icon: "matrix" },
    { href: "/admin/payments", label: "Payments", icon: "wallet" },
    { href: "/admin/users", label: "Users", icon: "users" },
    { href: "/admin/auto-upgrade", label: "Auto Upgrade", icon: "zap" },
    { href: "/admin/referrals", label: "Referrals", icon: "users" },
    { href: "/admin/reports", label: "Reports", icon: "receipt" },
    { href: "/admin/queue", label: "Queue", icon: "queue" },
    { href: "/admin/support", label: "Support Tickets", icon: "zap" },
    { href: "/admin/manual", label: "User manual", icon: "guide" },
  ],
  new: [
    { href: "/admin/np", label: "Home", icon: "dashboard" },
    { href: "/admin/np/withdrawals", label: "Withdrawals", icon: "wallet" },
    { href: "/admin/np/members", label: "Members", icon: "users" },
    { href: "/admin/np/tree", label: "Team tree", icon: "matrix" },
    { href: "/admin/np/start", label: "Start a plan", icon: "zap" },
    { href: "/admin/np/pool", label: "Pool & Bonanza", icon: "gift" },
    { href: "/admin/np/income", label: "Income history", icon: "receipt" },
    { href: "/admin/np/reports", label: "Reports", icon: "reports" },
    { href: "/admin/np/settings", label: "Settings", icon: "settings" },
    { href: "/admin/np/users", label: "Users", icon: "users" },
    { href: "/admin/np/payments", label: "Payments", icon: "wallet" },
    { href: "/admin/support", label: "Support", icon: "zap" },
    { href: "/admin/manual", label: "User manual", icon: "guide" },
  ],
};

const OLD_ONLY = ["/admin/slabs", "/admin/settings", "/admin/royalty", "/admin/roi-plan", "/admin/matrix", "/admin/auto-upgrade"];

/**
 * The page decides the mode when it belongs to one plan; pages shared by every
 * plan (users, payments, support, ...) keep whatever mode was last chosen.
 */
export function modeForPath(pathname: string, chosen: AdminPlanMode): AdminPlanMode {
  if (pathname === "/admin/np" || pathname.startsWith("/admin/np/")) return "new";
  if (pathname === "/admin/all") return "all";
  if (pathname === "/admin" || OLD_ONLY.some((p) => pathname === p || pathname.startsWith(p + "/"))) return "old";
  return chosen;
}

export const isMode = (v: unknown): v is AdminPlanMode => v === "all" || v === "old" || v === "new";
