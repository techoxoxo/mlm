"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Power } from "lucide-react";
import { toggleRoiInvestingAction, toggleRoiPlanEnabledAction } from "@/app/actions/admin";

const COPY = {
  payout: {
    confirmOff: "Turn the DAILY ROI PAYOUT off?\n\nExisting investors stop receiving daily ROI and level income until you turn it back on (missed days are paid when it is on again). New investing is not affected.",
    confirmOn: "Turn the DAILY ROI PAYOUT on?\n\nThe daily ROI runs again at the next scheduled time and pays any missed days.",
    on: "Daily ROI payout: ON. Click to turn off",
    off: "Daily ROI payout: OFF. Click to turn on",
  },
  investing: {
    confirmOff: "Close NEW investments?\n\nNobody can invest in the ROI plan any more. Existing investors keep getting their daily ROI.",
    confirmOn: "Open the ROI plan to NEW investments?",
    on: "New investments: OPEN. Click to close",
    off: "New investments: CLOSED. Click to open",
  },
} as const;

export function RoiToggleButton({ enabled, kind = "payout" }: { enabled: boolean; kind?: "payout" | "investing" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const t = COPY[kind];

  const toggle = () => {
    if (!window.confirm(enabled ? t.confirmOff : t.confirmOn)) return;
    startTransition(async () => {
      await (kind === "payout" ? toggleRoiPlanEnabledAction() : toggleRoiInvestingAction());
      router.refresh();
    });
  };

  return (
    <button
      onClick={toggle}
      disabled={pending}
      className="btn"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "10px 18px",
        fontWeight: 700,
        background: enabled ? "rgba(16,185,129,0.1)" : "rgba(148,163,184,0.1)",
        border: `1px solid ${enabled ? "rgba(16,185,129,0.3)" : "rgba(148,163,184,0.25)"}`,
        color: enabled ? "#10b981" : "var(--muted)",
      }}
    >
      {pending ? <Loader2 size={16} className="spin" /> : <Power size={16} />}
      {enabled ? t.on : t.off}
    </button>
  );
}
