"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { setAdminPlanModeAction } from "@/app/actions/adminPlan";
import { MODE_HOME, MODE_META, NAV, modeForPath, type AdminPlanMode } from "@/lib/adminPlan";

const ORDER: AdminPlanMode[] = ["new", "old"];

/**
 * Admin frame with a plan switch. The toggle decides which menu is shown:
 * "All plans" is the common dashboard, "Existing plans" the slab/royalty/ROI
 * menus, "New plan" the new income plan menus.
 */
export function AdminShell({ initialMode, children }: { initialMode: AdminPlanMode; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [chosen, setChosen] = useState<AdminPlanMode>(initialMode);
  const [, start] = useTransition();
  const mode = modeForPath(pathname, chosen);
  const meta = MODE_META[mode];

  const choose = (m: AdminPlanMode) => {
    setChosen(m);
    start(async () => {
      await setAdminPlanModeAction(m);
    });
    router.push(MODE_HOME[m]);
  };

  const toggle = (
    <div role="tablist" aria-label="Plan" style={{ display: "inline-flex", padding: 3, gap: 2, borderRadius: 12, border: "1px solid var(--border)", background: "rgba(255,255,255,0.04)" }}>
      {ORDER.map((m) => {
        const on = m === mode;
        return (
          <button
            key={m}
            role="tab"
            aria-selected={on}
            type="button"
            onClick={() => choose(m)}
            style={{
              border: "none",
              cursor: "pointer",
              padding: "7px 12px",
              borderRadius: 9,
              fontSize: 12.5,
              fontWeight: on ? 700 : 500,
              color: on ? "#0c0a08" : "var(--muted)",
              background: on ? "linear-gradient(135deg,#f5c453,#cc9f0e)" : "transparent",
              whiteSpace: "nowrap",
            }}
          >
            {MODE_META[m].label}
          </button>
        );
      })}
    </div>
  );

  return (
    <AppShell
      items={NAV[mode]}
      title={meta.title}
      subtitle={meta.subtitle}
      badge={
        <span style={{ display: "inline-flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {toggle}
          <Link href="/admin/manual" style={{ fontSize: 12.5, fontWeight: 700, color: "var(--gold)", border: "1px solid var(--border-2)", borderRadius: 999, padding: "6px 12px", whiteSpace: "nowrap" }}>? Manual</Link>
        </span>
      }
    >
      {children}
    </AppShell>
  );
}
